"""Lease one profile at a time; stale runs cannot overwrite corrected evidence."""

import logging
import time
from datetime import timedelta

from psycopg.types.json import Jsonb

from .ai import analyze, context, evidence_scope
from .db import connection, interval


def run_one():
    with connection() as db:
        job = db.execute("SELECT * FROM claim_profile()").fetchone()
    if not job:
        return False
    pid, lease = job["pid"], job["lease"]
    try:
        with connection(profile=pid) as db:
            profile = db.execute(
                "SELECT * FROM profiles WHERE id=%s", (pid,)
            ).fetchone()
            entries, articles, signature = context(db, profile)
            previous = db.execute(
                "SELECT fingerprint FROM schedules WHERE profile_id=%s", (pid,)
            ).fetchone()["fingerprint"]
        payload = (
            analyze(profile, entries, articles)
            if entries and previous != signature
            else None
        )
        with connection(profile=pid) as db:
            schedule = db.execute(
                "SELECT * FROM schedules WHERE profile_id=%s FOR UPDATE", (pid,)
            ).fetchone()
            if not schedule or schedule["lease_id"] != lease:
                return True
            current = db.execute(
                "SELECT * FROM profiles WHERE id=%s", (pid,)
            ).fetchone()
            if context(db, current)[2] != signature:
                db.execute(
                    "UPDATE schedules SET due=now(),lease_id=NULL,leased_until=NULL WHERE profile_id=%s",
                    (pid,),
                )
                return True
            if payload is not None:
                payload["scope"] = evidence_scope(current, articles)
                db.execute(
                    """INSERT INTO reports(profile_id,fingerprint,payload) VALUES(%s,%s,%s)
                    ON CONFLICT(profile_id,fingerprint) DO NOTHING""",
                    (pid, signature, Jsonb(payload)),
                )
            delay = timedelta(hours=float(current["interval_hours"] or interval()))
            db.execute(
                """UPDATE schedules SET checked_at=now(),fingerprint=%s,due=now()+%s,
                failures=0,lease_id=NULL,leased_until=NULL WHERE profile_id=%s""",
                (signature, delay, pid),
            )
    except Exception as exc:
        logging.warning("Insight retry scheduled (%s)", type(exc).__name__)
        with connection(profile=pid) as db:
            db.execute(
                """UPDATE schedules SET leased_until=NULL,lease_id=NULL,failures=failures+1,
                due=now()+interval '1 minute'*least(30,1+failures*2) WHERE profile_id=%s AND lease_id=%s""",
                (pid, lease),
            )
    return True


if __name__ == "__main__":
    interval()
    while True:
        try:
            if not run_one():
                time.sleep(15)
        except Exception as exc:
            logging.warning("Worker temporarily unavailable (%s)", type(exc).__name__)
            time.sleep(15)

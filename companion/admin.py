"""Local operator commands. Access IDs are written only to a private output file."""

import argparse
import json
import os
import secrets
import sys
from pathlib import Path

from psycopg import sql

from .db import connection, digest

ROOT = Path(__file__).parent


def draft(db, card):
    if card["audience"] not in ("all", "adult", "child") or not card["url"].startswith(
        "https://"
    ):
        raise ValueError("Specify audience all/adult/child and an HTTPS source")
    db.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (card["slug"],))
    db.execute(
        """INSERT INTO articles(slug,version,title,publisher,url,passage,condition,audience)
        VALUES (%(slug)s,(SELECT coalesce(max(version),0)+1 FROM articles WHERE slug=%(slug)s),
        %(title)s,%(publisher)s,%(url)s,%(passage)s,%(condition)s,%(audience)s)""",
        card,
    )


def migrate(db):
    db.execute("SELECT pg_advisory_xact_lock(8132172)")
    db.execute("CREATE TABLE IF NOT EXISTS migrations(version int PRIMARY KEY)")
    for role, key in [
        ("companion_web", "WEB_PASSWORD"),
        ("companion_worker", "WORKER_PASSWORD"),
    ]:
        if not db.execute(
            "SELECT 1 FROM pg_roles WHERE rolname=%s", (role,)
        ).fetchone():
            db.execute(
                sql.SQL("CREATE ROLE {} LOGIN PASSWORD {}").format(
                    sql.Identifier(role), sql.Literal(os.environ[key])
                )
            )
    if not db.execute("SELECT 1 FROM migrations WHERE version=1").fetchone():
        db.execute((ROOT / "schema.sql").read_text())
        for card in json.loads((ROOT / "review_queue.json").read_text()):
            draft(db, card)
        db.execute("INSERT INTO migrations VALUES(1)")
    if not db.execute("SELECT 1 FROM migrations WHERE version=2").fetchone():
        db.execute((ROOT / "002_evidence.sql").read_text())
        db.execute("INSERT INTO migrations VALUES(2)")
    if not db.execute("SELECT 1 FROM migrations WHERE version=3").fetchone():
        db.execute((ROOT / "003_studio.sql").read_text())
        db.execute("INSERT INTO migrations VALUES(3)")
    if not db.execute("SELECT 1 FROM migrations WHERE version=4").fetchone():
        db.execute((ROOT / "004_studio_archive.sql").read_text())
        db.execute("INSERT INTO migrations VALUES(4)")


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="action", required=True)
    sub.add_parser("migrate")
    invite = sub.add_parser("invite")
    invite.add_argument("name")
    invite.add_argument("--household", help="Existing household UUID")
    rotate = sub.add_parser("rotate")
    rotate.add_argument("account_id")
    sub.add_parser("articles")
    sub.add_parser("draft")
    for action in ("approve", "withdraw"):
        command = sub.add_parser(action)
        command.add_argument("id")
        command.add_argument("--reviewer", required=True)
    args = p.parse_args()
    with connection() as db:
        if args.action == "migrate":
            migrate(db)
        elif args.action in ("invite", "rotate"):
            if sys.stdout.isatty():
                sys.exit(
                    "Redirect stdout to a private access-ID file using scripts/invite."
                )
            if args.action == "rotate":
                aid = args.account_id
                if not db.execute(
                    "SELECT 1 FROM accounts WHERE id=%s FOR UPDATE", (aid,)
                ).fetchone():
                    sys.exit("Unknown account ID")
                db.execute(
                    "DELETE FROM identities WHERE provider='access_id' AND account_id=%s",
                    (aid,),
                )
                db.execute("DELETE FROM sessions WHERE account_id=%s", (aid,))
            else:
                hid = (
                    args.household
                    or db.execute(
                        "INSERT INTO households(name) VALUES(%s) RETURNING id",
                        (args.name + "'s household",),
                    ).fetchone()["id"]
                )
                aid = db.execute(
                    "INSERT INTO accounts(name) VALUES(%s) RETURNING id", (args.name,)
                ).fetchone()["id"]
                db.execute("INSERT INTO memberships VALUES(%s,%s)", (hid, aid))
            token = secrets.token_urlsafe(27)
            db.execute(
                "INSERT INTO identities VALUES('access_id',%s,%s)", (digest(token), aid)
            )
            db.commit()
            print(token)
        elif args.action == "articles":
            for row in db.execute(
                "SELECT id,slug,version,status,title,passage,url,audience,condition,reviewer FROM articles ORDER BY slug,version"
            ):
                print(json.dumps(row, default=str))
        elif args.action == "draft":
            draft(db, json.load(sys.stdin))
        else:
            article = db.execute(
                "SELECT * FROM articles WHERE id=%s FOR UPDATE", (args.id,)
            ).fetchone()
            expected = "draft" if args.action == "approve" else "approved"
            if (
                not article
                or article["status"] != expected
                or not args.reviewer.strip()
            ):
                sys.exit("Invalid reviewer or article state")
            if args.action == "approve":
                db.execute(
                    "UPDATE articles SET status='withdrawn' WHERE slug=%s AND status='approved'",
                    (article["slug"],),
                )
                db.execute(
                    "UPDATE articles SET status='approved',reviewer=%s,reviewed_at=now() WHERE id=%s",
                    (args.reviewer, args.id),
                )
            else:
                db.execute(
                    "UPDATE articles SET status='withdrawn' WHERE id=%s", (args.id,)
                )
            db.execute("UPDATE schedules SET due=now()")


if __name__ == "__main__":
    main()

"""Project the Nourish document onto the existing account and profile grants."""

import hashlib
import json
import re
from datetime import datetime
from uuid import UUID, uuid5
from zoneinfo import ZoneInfo
import os

JOURNAL_ZONE = ZoneInfo(os.getenv("JOURNAL_TIMEZONE", "America/Los_Angeles"))

from flask import abort
from psycopg.types.json import Jsonb

COLLECTIONS = ("threads", "notes", "drafts", "trackers")
MAPS = (
    "homeCards",
    "households",
    "dismissed",
    "timelineLayouts",
    "healthMetrics",
    "trackerPins",
    "libraryPreferences",
)
TYPES = dict(
    meal="Meal",
    symptom="Symptom",
    activity="Activity",
    sleep="Sleep",
    measurement="Measurement",
    note="Note",
)
KINDS = {v: k for k, v in TYPES.items()}
KINDS["Drink"] = "meal"


def load(db, actor):
    # Serialize roster changes with other Studio saves. Content revisions also
    # include native API writes and grant changes visible to this account.
    db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s,0))", (str(actor),))
    people = db.execute("""SELECT p.*,g.permission,s.content FROM profiles p
        JOIN grants g ON g.profile_id=p.id AND g.account_id=actor()
        LEFT JOIN studio_sections s ON s.profile_id=p.id
        WHERE NOT archived ORDER BY p.name,p.id""").fetchall()
    roster = {p["studio_key"] or "profile-" + str(p["id"]): p for p in people}
    pref = (
        db.execute(
            "SELECT * FROM studio_preferences WHERE account_id=actor()"
        ).fetchone()
        or {}
    )
    state = {k: [] for k in (*COLLECTIONS, "entries")}
    state.update(profiles={}, initialized=True)
    native = {}
    for key, p in roster.items():
        state["profiles"][key] = p["name"]
        section = p["content"] or {}
        for k in COLLECTIONS:
            state[k].extend(section.get(k, []))
        for k in MAPS:
            if k in section:
                state.setdefault(k, {})[key] = section[k]
        rows = db.execute(
            """SELECT id,kind,body,source,food,occurred_at,studio_record FROM entries
            WHERE profile_id=%s ORDER BY occurred_at DESC,id""",
            (p["id"],),
        ).fetchall()
        for row in rows:
            stamp = row["occurred_at"].astimezone(JOURNAL_ZONE)
            record = dict(
                id=str(row["id"]),
                type=TYPES[row["kind"]],
                title=row["body"],
                notes="",
                date=stamp.date().isoformat(),
                time=stamp.strftime("%H:%M"),
                source=row["source"],
                **({"food": row["food"]} if row["food"] else {}),
            )
            saved = row["studio_record"] or {}
            if "type" in saved:
                record = dict(saved, p=key)
            else:
                record.update(saved, p=key)
            state["entries"].append(record)
            native[key, record["id"]] = row["id"]
    if not roster:
        # Allocate the first journal only when the user saves it.
        key = "profile-" + str(actor)
        state["profiles"][key] = "My profile"
    active = pref.get("active_profile")
    state["profile"] = (
        active
        if active in state["profiles"]
        else ("mira" if "mira" in roster else next(iter(state["profiles"])))
    )
    signature = [
        state,
        [(k, p["revision"], p["permission"]) for k, p in roster.items()],
    ]
    # The original client treats revisions as opaque JSON numbers.
    revision = int(
        hashlib.sha256(
            json.dumps(signature, sort_keys=True, default=str).encode()
        ).hexdigest()[:13],
        16,
    )
    return (
        dict(
            state=state,
            revision=revision,
            displayName=pref.get("display_name")
            or (next(iter(roster.values()))["name"] if roster else ""),
        ),
        roster,
        native,
    )


def sections(state, key):
    return {
        **{k: [r for r in state.get(k, []) if r["p"] == key] for k in COLLECTIONS},
        **{k: state[k][key] for k in MAPS if key in state.get(k, {})},
    }


def save(db, actor, payload):
    # All Studio writers, including different caregivers, take the same lock
    # before loading their base revision. Native writes are serialized by row locks.
    db.execute("SELECT pg_advisory_xact_lock(8132173)")
    db.execute("SELECT id FROM profiles WHERE NOT archived ORDER BY id FOR SHARE")
    current, roster, native = load(db, actor)
    if payload.get("revision") != current["revision"]:
        abort(409, "This journal changed in another tab or device.")
    state = payload.get("state")
    if not isinstance(state, dict):
        abort(400)
    names = state.get("profiles")
    if not isinstance(names, dict) or not names or state.get("profile") not in names:
        abort(400)
    for k, name in names.items():
        if (
            (
                not re.fullmatch(r"profile-[a-z0-9-]{8,64}", k)
                and not (k in roster and k in ("mira", "leo"))
            )
            or not isinstance(name, str)
            or not 1 <= len(name.strip()) <= 80
        ):
            abort(400)
    for k in (*COLLECTIONS, "entries"):
        if not isinstance(state.get(k, []), list) or any(
            not isinstance(r, dict) or r.get("p") not in names for r in state.get(k, [])
        ):
            abort(400)
    if any(not isinstance(state.get(k, {}), dict) for k in MAPS):
        abort(400)
    old = current["state"]
    for key in roster.keys() - names.keys():
        if roster[key]["permission"] != "manager":
            abort(403)
        db.execute(
            "UPDATE profiles SET archived=true WHERE id=%s", (roster[key]["id"],)
        )
    before = {(r["p"], r["id"]): r for r in old["entries"]}
    for key, name in names.items():
        if key not in roster:
            household = db.execute(
                "SELECT id FROM households ORDER BY id LIMIT 1"
            ).fetchone()
            if not household:
                abort(403)
            pid = db.execute(
                "SELECT new_profile(%s,%s,'unspecified',ARRAY['inflammation']) id",
                (household["id"], name),
            ).fetchone()["id"]
            db.execute("UPDATE profiles SET studio_key=%s WHERE id=%s", (key, pid))
            permission = "manager"
        else:
            pid, permission = roster[key]["id"], roster[key]["permission"]
            if name != roster[key]["name"]:
                if permission != "manager":
                    abort(403)
                db.execute("UPDATE profiles SET name=%s WHERE id=%s", (name, pid))
        section = sections(state, key)
        if section != sections(old, key):
            if permission == "viewer":
                abort(403)
            db.execute(
                """INSERT INTO studio_sections VALUES(%s,%s) ON CONFLICT(profile_id)
                       DO UPDATE SET content=excluded.content""",
                (pid, Jsonb(section)),
            )
        seen = set()
        for r in state.get("entries", []):
            if r["p"] != key:
                continue
            rid = r.get("id")
            if not isinstance(rid, str) or not 1 <= len(rid) <= 150 or rid in seen:
                abort(400)
            seen.add(rid)
            if before.get((key, rid)) == r:
                continue
            if permission == "viewer":
                abort(403)
            try:
                stamp = datetime.fromisoformat(
                    r["date"] + "T" + (r.get("time") or "12:00")
                ).replace(tzinfo=JOURNAL_ZONE)
                title = r["title"]
                if not isinstance(title, str) or not title.strip():
                    raise ValueError()
            except (KeyError, ValueError, TypeError):
                abort(400, "Invalid journal entry.")
            if not isinstance(r.get("notes", ""), str) or not isinstance(
                r.get("type"), str
            ):
                abort(400, "Invalid journal entry.")
            body = "\n".join(filter(None, [title, r.get("notes", "")]))
            vals = (KINDS.get(r.get("type"), "note"), body, stamp, Jsonb(r))
            if (key, rid) in native:
                db.execute(
                    """UPDATE entries SET kind=%s,body=%s,occurred_at=%s,studio_record=%s,
                           updated_at=now() WHERE id=%s AND profile_id=%s""",
                    (*vals, native[key, rid], pid),
                )
            else:
                eid = uuid5(UUID(str(pid)), rid)
                db.execute(
                    """INSERT INTO entries(kind,body,occurred_at,studio_record,id,profile_id,author,source)
                       VALUES(%s,%s,%s,%s,%s,%s,actor(),'text')""",
                    (*vals, eid, pid),
                )
        removed = [
            eid for (p, rid), eid in native.items() if p == key and rid not in seen
        ]
        if removed:
            if permission == "viewer":
                abort(403)
            db.execute(
                "DELETE FROM entries WHERE profile_id=%s AND id=ANY(%s)", (pid, removed)
            )
    db.execute(
        """INSERT INTO studio_preferences(account_id,active_profile) VALUES(actor(),%s)
               ON CONFLICT(account_id) DO UPDATE SET active_profile=excluded.active_profile""",
        (state["profile"],),
    )
    return {"revision": load(db, actor)[0]["revision"]}

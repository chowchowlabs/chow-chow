"""Exercise the real schema with unprivileged roles in a disposable database."""

import os
import secrets
from contextlib import contextmanager
from datetime import datetime, timezone
from unittest.mock import patch
from uuid import uuid4

from tests.studio import exercise as exercise_studio
from companion import ai, worker
from companion.admin import migrate
from companion.db import connection, digest
from companion.web import app

admin_password = os.environ["PGPASSWORD"]


@contextmanager
def role(user):
    password = {
        "postgres": admin_password,
        "companion_worker": os.environ["WORKER_PASSWORD"],
        "companion_web": os.environ["WEB_PASSWORD"],
    }[user]
    with patch.dict(os.environ, {"PGUSER": user, "PGPASSWORD": password}):
        yield


def account(code, hid=None):
    with role("postgres"), connection() as db:
        hid = (
            hid
            or db.execute(
                "INSERT INTO households(name) VALUES('Household') RETURNING id"
            ).fetchone()["id"]
        )
        aid = db.execute(
            "INSERT INTO accounts(name) VALUES('Test') RETURNING id"
        ).fetchone()["id"]
        db.execute("INSERT INTO memberships VALUES(%s,%s)", (hid, aid))
        db.execute(
            "INSERT INTO identities VALUES('access_id',%s,%s)", (digest(code), aid)
        )
    return str(aid), str(hid)


def call(client, route, data=None, method=None, status=200):
    with role("companion_web"):
        r = client.open(
            "/api/" + route,
            method=method or ("POST" if data is not None else "GET"),
            json=data,
            headers={"X-Companion-Request": "1"},
        )
    assert r.status_code == status, (route, r.status_code, r.json)
    return r.json


def run():
    with role("postgres"), connection() as db:
        assert os.environ.get("COMPANION_TEST_DB") == "1"
        migrate(db)
        assert db.execute("SELECT count(*) AS n FROM accounts").fetchone()["n"] == 0
    a, b, c = [app.test_client() for _ in range(3)]
    creds = [secrets.token_urlsafe() for _ in range(3)]
    _, house = account(creds[0])
    caregiver, _ = account(creds[1], house)
    _, otherhouse = account(creds[2])
    for client, key in zip((a, b, c), creds):
        call(client, "login", {"code": key})
    call(c, "profiles", {"household_id": house, "name": "Forbidden"}, status=404)

    def person(name, age):
        return call(
            a,
            "profiles",
            {"household_id": house, "name": name, "audience": age},
            status=201,
        )["id"]

    kid = person("Fictional child", "child")
    adult = person("Fictional adult", "adult")
    assert not call(b, "me")["profiles"]
    first = "profiles/" + kid + "/"
    sibling = "profiles/" + adult + "/"
    call(a, first + "access", {"account_id": caregiver, "permission": "viewer"})
    call(b, sibling + "journal", status=404)
    call(c, first + "journal", status=404)
    assert len(call(b, "me")["profiles"]) == 1
    body = {
        "kind": "meal",
        "body": "Fictional lunch: apple slices.",
        "source": "text",
        "occurred_at": datetime.now(timezone.utc).isoformat(),
    }
    eid = str(uuid4())
    entry = first + "entries/" + eid
    call(b, first + "ask", {"question": "Read-only journal"}, status=403)
    call(b, entry, body, "PUT", 403)
    call(a, entry, body, "PUT")
    call(a, entry, body, "PUT")
    assert (
        len(call(b, first + "journal")["entries"]) == 1
        and not call(a, sibling + "journal")["entries"]
    )
    call(a, first + "access", {"account_id": caregiver, "permission": "editor"})
    call(
        b, entry, {**body, "body": "Fictional lunch: apple slices and toast."}, "PATCH"
    )
    assert not call(a, first + "journal")["articles"]
    with role("postgres"), connection() as db:
        article = db.execute("""INSERT INTO articles(slug,version,title,publisher,url,passage,condition,audience,status,reviewer,reviewed_at)
          VALUES('fixture',1,'Review fixture','Test','https://example.org','Fictional approved fixture.','inflammation','adult','approved','Test reviewer',now()) RETURNING id""").fetchone()[
            "id"
        ]
    assert not call(a, first + "journal")["articles"]
    assert len(call(a, sibling + "journal")["articles"]) == 1
    call(
        a,
        first.rstrip("/"),
        {
            "name": "Fictional child",
            "audience": "child",
            "conditions": ["inflammation"],
            "interval_hours": 1.5,
        },
        "PATCH",
    )
    fake = {
        "observations": [{"text": "One lunch was recorded.", "entry_ids": ["E1"]}],
        "article_ids": [],
        "follow_up": "Portion was not recorded.",
    }
    analyze_patch = patch.object(ai, "generate", return_value=fake)
    with analyze_patch as generator, role("companion_worker"):
        while worker.run_one():
            pass
        assert generator.call_count == 1
        with role("postgres"), connection() as db:
            db.execute("UPDATE schedules SET due=now() WHERE profile_id=%s", (kid,))
        assert worker.run_one() and generator.call_count == 1
    result = call(b, first + "journal")
    assert result["report"]["payload"]["observations"][0]["entry_ids"] == [eid]
    delta = datetime.fromisoformat(result["schedule"]["due"]) - datetime.fromisoformat(
        result["schedule"]["checked_at"]
    )
    assert delta.total_seconds() == 5400
    with patch.object(ai, "generate", return_value={**fake, "article_ids": ["A3"]}):
        call(a, first + "ask", {"question": "What did I log?"}, status=503)
    with patch.object(ai, "generate", return_value=fake):
        call(a, first + "ask", {"question": "What did I log?"})
    assert call(a, first + "journal")["questions"]
    if os.getenv("LIVE_SERVICES") == "1":
        items = call(a, first + "foods?q=haldi")["items"]
        assert items
        call(a, entry, {**body, "food_id": items[0]["id"], "grams": 3}, "PATCH")
        assert call(a, first + "journal")["entries"][0]["food"]["revision"] is not None
        draft = call(
            a,
            first + "draft",
            {"note": "Fictional log: walked for fifteen minutes after lunch."},
        )["draft"]
        assert draft["kind"] == "activity"
        live = call(a, first + "ask", {"question": "What did I log for lunch?"})
        assert live["answer"]["observations"]
        with role("postgres"), connection() as db:
            db.execute("UPDATE schedules SET due=now() WHERE profile_id=%s", (kid,))
        with role("companion_worker"):
            assert worker.run_one()
        assert call(a, first + "journal")["report"]
        print(
            "Verified live food search, portion snapshot, Claude draft, question and scheduled insight."
        )
    # An appended entry leaves the previous dated report available until the next review.
    call(
        a,
        first + "entries/" + str(uuid4()),
        {**body, "body": "Fictional evening note."},
        "PUT",
    )
    assert call(a, first + "journal")["report"]["has_new_entries"]
    # Validate an allowed source and exercise withdrawal against a previously published answer.
    source_answer = {**fake, "observations": [], "article_ids": ["A1"]}
    with patch.object(ai, "generate", return_value=source_answer):
        reply = call(a, sibling + "ask", {"question": "Which reviewed sources apply?"})
    assert reply["answer"]["articles"][0]["id"] == str(article)
    with role("postgres"), connection() as db:
        db.execute("UPDATE articles SET status='withdrawn' WHERE id=%s", (article,))
    assert not call(a, sibling + "journal")["questions"]
    call(a, entry, {}, "DELETE")
    assert not call(a, first + "journal")["report"]
    call(a, first + "access", {"account_id": caregiver, "permission": "remove"})
    call(b, first + "journal", status=404)
    with role("companion_web"), connection() as db:
        assert not db.execute("SELECT * FROM entries").fetchall()
        assert not db.execute("SELECT * FROM profiles").fetchall()
        assert not db.execute("SELECT * FROM reports").fetchall()
    call(a, "logout", {})
    call(a, "me", status=401)
    print(
        "Verified tenant and sibling isolation, caregiver roles, revocation, idempotent logging, evidence, scheduling and session logout."
    )


if __name__ == "__main__":
    run()
    exercise_studio(app, role, account)
    print("Studio sign-in, persistence, conflicts and profile grants passed.")

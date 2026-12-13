import base64
import math
import secrets
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from flask import Flask, abort, g, jsonify, request, redirect
from psycopg.types.json import Jsonb
from werkzeug.exceptions import HTTPException

from . import ai, food, studio
from .db import connection, digest, interval

app = Flask(__name__, static_folder=None)
app.register_blueprint(studio.bp)
app.config["MAX_CONTENT_LENGTH"] = 20 * 1024 * 1024


def serialize(value):
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, Decimal):
        return float(value)
    return str(value)


app.json.default = serialize


def text(key, limit, default=None):
    value = request.json.get(key, default)
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= limit:
        abort(400, f"Check the {key.replace('_', ' ')} field.")
    return value.strip()


def identity(value):
    try:
        return UUID(str(value))
    except ValueError:
        abort(400, "Invalid identifier.")


def profile_access(db, pid, roles=None):
    row = db.execute(
        """SELECT p.*,g.permission FROM profiles p JOIN grants g ON p.id=g.profile_id
        WHERE p.id=%s AND g.account_id=actor() AND NOT p.archived""",
        (pid,),
    ).fetchone()
    if not row:
        abort(404, "Profile unavailable.")
    if roles and row["permission"] not in roles:
        abort(403, "This account does not have permission for that action.")
    return row


@app.before_request
def authorize():
    ui = studio.ui_request()
    if not ui and not request.path.startswith("/api/"):
        return
    if request.method not in ("GET", "HEAD"):
        if ui:
            if not studio.same_origin():
                abort(403)
            if request.path.startswith("/api/") and (
                not request.is_json or not isinstance(request.json, dict)
            ):
                abort(400)
        else:
            if request.headers.get("X-Companion-Request") != "1" or not request.is_json:
                abort(403, "Use the companion to submit this request.")
            if not isinstance(request.json, dict):
                abort(400, "Expected an object.")
    if request.path == "/api/login":
        return
    g.token = digest(request.cookies.get("avocado_session", ""))
    with connection() as db:
        g.actor = db.execute("SELECT session_actor(%s) AS id", (g.token,)).fetchone()[
            "id"
        ]
    if not g.actor:
        if request.endpoint == "studio.join" or request.path in (
            "/patient/studio/chow-chow-mark.svg",
            "/patient/studio/appearance.js",
            "/patient/studio/appearance.css",
        ):
            return
        if (
            ui
            and request.method in ("GET", "HEAD")
            and not request.path.startswith("/api/")
        ):
            target = request.path.strip("/")
            return redirect(
                "/join?next=" + target if studio.DEST.fullmatch(target) else "/join",
                303,
            )
        abort(401, "Sign in with your access ID.")


@app.after_request
def headers(response):
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; connect-src 'self' wss://generativelanguage.googleapis.com; media-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; worker-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    )
    return response


@app.errorhandler(HTTPException)
def http_error(exc):
    return jsonify(error=exc.description), exc.code


@app.errorhandler(ai.ModelUnavailable)
def unavailable(exc):
    return jsonify(error=str(exc)), 503


@app.get("/")
def home():
    return redirect("/patient/studio/", 303)


@app.get("/health")
def health():
    with connection() as db:
        db.execute("SELECT 1")
    return {"status": "ok"}


@app.post("/api/login")
def login():
    response = start_login(text("code", 160), jsonify(ok=True))
    if response is None:
        abort(401, "Access ID was not recognized.")
    return response


def start_login(code, response):
    token = secrets.token_urlsafe(36)
    with connection() as db:
        account = db.execute(
            "SELECT start_session(%s,%s) AS id",
            (digest(code.strip()), digest(token)),
        ).fetchone()["id"]
    if not account:
        return None
    local = request.host.split(":")[0] in ("localhost", "127.0.0.1")
    response.set_cookie(
        "avocado_session",
        token,
        httponly=True,
        secure=not local,
        samesite="Strict",
        max_age=14 * 86400,
    )
    return response


@app.post("/api/logout")
def logout():
    with connection() as db:
        db.execute("SELECT end_session(%s)", (g.token,))
    response = jsonify(ok=True)
    response.delete_cookie("avocado_session")
    return response


@app.get("/api/me")
def me():
    with connection(g.actor) as db:
        households = db.execute("SELECT * FROM households ORDER BY name,id").fetchall()
        profiles = db.execute("""SELECT p.*,g.permission FROM profiles p JOIN grants g ON p.id=g.profile_id
          WHERE g.account_id=actor() AND NOT p.archived ORDER BY p.name,p.id""").fetchall()
    return {
        "account_id": g.actor,
        "households": households,
        "profiles": profiles,
        "interval_hours": interval(),
    }


def profile_fields():
    audience = text("audience", 16, "unspecified")
    if audience not in ("adult", "child", "unspecified"):
        abort(400, "Choose an age group.")
    conditions = request.json.get("conditions", ["inflammation"])
    if (
        not isinstance(conditions, list)
        or len(conditions) > 12
        or any(
            not isinstance(c, str) or not 1 <= len(c.strip()) <= 80 for c in conditions
        )
    ):
        abort(400, "Check condition names.")
    return text("name", 80), audience, sorted({c.strip().lower() for c in conditions})


@app.post("/api/profiles")
def create_profile():
    name, audience, focus = profile_fields()
    with connection(g.actor) as db:
        pid = db.execute(
            "SELECT new_profile(%s,%s,%s,%s) AS id",
            (identity(request.json.get("household_id")), name, audience, focus),
        ).fetchone()["id"]
        if not pid:
            abort(404, "Household unavailable.")
    return {"id": pid}, 201


@app.patch("/api/profiles/<uuid:pid>")
def settings(pid):
    name, audience, focus = profile_fields()
    hours = request.json.get("interval_hours")
    if hours is not None and (
        type(hours) not in (float, int) or not 0.05 <= hours <= 720
    ):
        abort(400, "Choose an interval between 0.05 and 720 hours.")
    with connection(g.actor) as db:
        profile_access(db, pid, ["manager"])
        db.execute(
            "UPDATE profiles SET name=%s,audience=%s,conditions=%s,interval_hours=%s WHERE id=%s",
            (name, audience, focus, hours, pid),
        )
    return {"ok": True}


@app.route("/api/profiles/<uuid:pid>/access", methods=["GET", "POST"])
def share(pid):
    with connection(g.actor) as db:
        profile_access(db, pid, ["manager"])
        if request.method == "GET":
            return {
                "grants": db.execute(
                    "SELECT account_id,permission FROM grants WHERE profile_id=%s",
                    (pid,),
                ).fetchall()
            }
        result = db.execute(
            "SELECT share_profile(%s,%s,%s) AS ok",
            (pid, identity(request.json.get("account_id")), text("permission", 12)),
        ).fetchone()
        if not result["ok"]:
            abort(400, "Check the household account ID and permission.")
    return {"ok": True}


@app.get("/api/profiles/<uuid:pid>/journal")
def journal(pid):
    with connection(g.actor) as db:
        p = profile_access(db, pid)
        entries, articles, signature = ai.context(db, p)
        schedule = db.execute(
            "SELECT checked_at,due,failures FROM schedules WHERE profile_id=%s", (pid,)
        ).fetchone()
        scope = ai.evidence_scope(p, articles)
        report = db.execute(
            """SELECT payload,generated_at,fingerprint<>%s AS has_new_entries FROM reports
              WHERE profile_id=%s AND payload->>'scope'=%s ORDER BY generated_at DESC LIMIT 1""",
            (signature, pid, scope),
        ).fetchone()
        turns = db.execute(
            """SELECT prompt,payload->'answer' AS answer,created_at FROM questions
          WHERE profile_id=%s AND payload->>'scope'=%s ORDER BY created_at DESC LIMIT 12""",
            (pid, scope),
        ).fetchall()
    return {
        "entries": entries,
        "articles": articles,
        "schedule": schedule,
        "report": report,
        "questions": turns,
    }


@app.get("/api/profiles/<uuid:pid>/entries")
def timeline(pid):
    with connection(g.actor) as db:
        profile_access(db, pid)
        offset = request.args.get("offset", 0, type=int)
        rows = db.execute(
            """SELECT id,author,kind,occurred_at,body,food,source FROM entries WHERE profile_id=%s
            ORDER BY occurred_at DESC,id LIMIT 51 OFFSET %s""",
            (pid, max(0, offset)),
        ).fetchall()
    return {"items": rows[:50], "more": len(rows) > 50}


@app.get("/api/profiles/<uuid:pid>/foods")
def search_food(pid):
    with connection(g.actor) as db:
        profile_access(db, pid)
    q = request.args.get("q", "").strip()
    if not 2 <= len(q) <= 120:
        abort(400, "Enter a food name between 2 and 120 characters.")
    return {"items": food.search(q)}


@app.post("/api/profiles/<uuid:pid>/draft")
def draft(pid):
    with connection(g.actor) as db:
        profile_access(db, pid, ["manager", "editor"])
    note = request.json.get("note", "")
    image = request.json.get("image")
    if not isinstance(note, str) or len(note) > 4000 or not (note.strip() or image):
        abort(400, "Add a short note or photo.")
    if image is not None:
        try:
            if not isinstance(image, str) or not base64.b64decode(
                image, validate=True
            ).startswith(b"\xff\xd8\xff"):
                raise ValueError()
        except ValueError:
            abort(400, "Use a JPEG photo.")
    result = ai.make_draft(note, image)
    return {"draft": result, "profile_id": pid}


@app.route(
    "/api/profiles/<uuid:pid>/entries/<uuid:eid>",
    methods=["GET", "PUT", "PATCH", "DELETE"],
)
def entry(pid, eid):
    with connection(g.actor) as db:
        profile_access(
            db, pid, None if request.method == "GET" else ["manager", "editor"]
        )
        previous = db.execute(
            "SELECT * FROM entries WHERE profile_id=%s AND id=%s", (pid, eid)
        ).fetchone()
        if request.method == "PUT" and previous:
            return {"id": eid}
        if request.method != "PUT" and not previous:
            abort(404, "Entry unavailable.")
        if request.method == "GET":
            return previous
        if request.method == "DELETE":
            db.execute("DELETE FROM entries WHERE profile_id=%s AND id=%s", (pid, eid))
            return {"ok": True}
    kind = text("kind", 20)
    if kind not in ai.KINDS:
        abort(400, "Choose a journal category.")
    body = text("body", 4000)
    source = text("source", 30, "text")
    if source not in ("text", "photo", "voice"):
        abort(400, "Unknown capture source.")
    try:
        occurred = datetime.fromisoformat(text("occurred_at", 50))
        if occurred.tzinfo is None:
            raise ValueError()
    except ValueError:
        abort(400, "Specify a date and time with a timezone.")
    match = request.json.get("food_id")
    grams = request.json.get("grams")
    if grams is not None and (
        type(grams) not in (float, int)
        or not math.isfinite(grams)
        or not 0 < grams <= 20000
    ):
        abort(400, "Check the portion in grams.")
    snapshot = None
    if match:
        if kind != "meal":
            abort(400, "Food matches belong to meal entries.")
        existing = (previous or {}).get("food") or {}
        if existing.get("id") == str(match) and existing.get("grams") == grams:
            snapshot = existing
        else:
            snapshot = food.snapshot(identity(match), grams)
    with connection(g.actor) as db:
        profile_access(db, pid, ["manager", "editor"])
        if request.method == "PUT":
            db.execute(
                """INSERT INTO entries(id,profile_id,author,kind,body,occurred_at,source,food)
                VALUES(%s,%s,actor(),%s,%s,%s,%s,%s) ON CONFLICT(id) DO NOTHING""",
                (
                    eid,
                    pid,
                    kind,
                    body,
                    occurred,
                    source,
                    Jsonb(snapshot) if snapshot else None,
                ),
            )
            if not db.execute(
                "SELECT 1 FROM entries WHERE id=%s AND profile_id=%s", (eid, pid)
            ).fetchone():
                abort(409, "Choose a new entry ID.")
        else:
            result = db.execute(
                """UPDATE entries SET kind=%s,body=%s,occurred_at=%s,food=%s,updated_at=now(),
                studio_record=CASE WHEN studio_record IS NOT NULL THEN jsonb_build_object('id',studio_record->'id') END
                WHERE id=%s AND profile_id=%s AND updated_at=%s""",
                (
                    kind,
                    body,
                    occurred,
                    Jsonb(snapshot) if snapshot else None,
                    eid,
                    pid,
                    previous["updated_at"],
                ),
            )
            if not result.rowcount:
                abort(409, "Entry changed. Reload and try again.")
    return {"id": eid}


@app.post("/api/profiles/<uuid:pid>/ask")
def ask(pid):
    question = text("question", 1600)
    with connection(g.actor) as db:
        p = profile_access(db, pid, ["manager", "editor"])
        entries, articles, signature = ai.context(db, p)
        scope = ai.evidence_scope(p, articles)
        previous = db.execute(
            """SELECT prompt,payload->'answer'->'observations' AS observations FROM questions
            WHERE profile_id=%s AND payload->>'scope'=%s ORDER BY created_at DESC LIMIT 4""",
            (pid, scope),
        ).fetchall()
    answer = ai.analyze(p, entries, articles, question, list(reversed(previous)))
    with connection(g.actor) as db:
        current = profile_access(db, pid, ["manager", "editor"])
        if ai.context(db, current)[2] != signature:
            abort(409, "The evidence changed. Please ask again.")
        db.execute(
            "INSERT INTO questions(profile_id,author,prompt,payload) VALUES(%s,actor(),%s,%s)",
            (pid, question, Jsonb({"scope": scope, "answer": answer})),
        )
    return {"answer": answer}

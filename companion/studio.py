"""Hosted routes for the Nourish Patient Studio client."""

import json
import re
import subprocess
from pathlib import Path
from urllib.parse import urlencode
from uuid import UUID, uuid4

from flask import (
    Blueprint,
    Response,
    abort,
    g,
    jsonify,
    redirect,
    render_template,
    request,
    send_from_directory,
)
from psycopg.types.json import Jsonb

from . import ai, food, food_graph, gemini, live_voice, meal_specialist, studio_food, studio_journal
from .db import connection

bp = Blueprint("studio", __name__)
ROOT = Path(__file__).resolve().parent.parent / "studio"
GUIDANCE = json.loads(Path(__file__).with_name("studio_guidance.json").read_text())
DEST = re.compile(
    r"(?:knowledge|library|journal|timeline|trends|insights|library/recipe/[a-z0-9-]{1,160})\Z"
)


def ui_request():
    return request.blueprint == bp.name or request.endpoint == "home"


def same_origin():
    return request.headers.get("Origin") == request.host_url.rstrip("/")


def action(name, args, state=None, cards=None):
    packet = json.dumps(
        dict(action=name, args=args, state=state, cards=cards or []), default=str
    )
    try:
        result = subprocess.run(
            ["node", str(ROOT / "actions.mjs")],
            input=packet,
            capture_output=True,
            text=True,
            timeout=91,
        )
    except subprocess.TimeoutExpired:
        abort(503, "The request timed out.")
    if result.returncode:
        abort(
            400 if result.returncode == 2 else 503,
            "Chow Chow couldn’t complete that request.",
        )
    return json.loads(result.stdout)


@bp.route("/join", methods=["GET", "POST"])
def join():
    from .web import start_login

    target = request.args.get("next", "")
    target = target if DEST.fullmatch(target) else ""
    dest = (
        "/knowledge"
        if target == "knowledge"
        else "/patient/studio/" + ("#" + target if target else "")
    )
    if getattr(g, "actor", None):
        return redirect(dest, 303)
    url = "/join" + ("?" + urlencode({"next": target}) if target else "")
    if request.method == "POST":
        resp = start_login(request.form.get("code", "")[:160], redirect(dest, 303))
        if resp is not None:
            return resp
    invalid = request.method == "POST"
    return render_template(
        "join.html", action=url, error=invalid
    ), 401 if invalid else 200


@bp.post("/logout")
def sign_out():
    from .web import logout

    return logout()


@bp.get("/patient")
@bp.get("/patient/")
@bp.get("/patient/studio")
def patient():
    return redirect("/patient/studio/", 303)


@bp.get("/patient/studio/")
@bp.get("/patient/studio/<name>")
def assets(name="index.html"):
    if name not in {
        "index.html",
        "chow-chow-mark.svg",
        "appearance.js",
        "app.js",
        "appearance.css",
        "style.css",
    }:
        abort(404)
    return send_from_directory(ROOT / "public", name)


@bp.get("/patient/studio/whisper/<path:name>")
def whisper_asset(name):
    if name not in {
        "index.js",
        "worker.js",
        "wasm/whisper-node.js",
        "wasm/whisper-node.wasm",
        "base-q5_1.bin",
        "licenses.txt",
    }:
        abort(404)
    return send_from_directory(ROOT / "public/whisper", name)


@bp.get("/inflammation/<path:name>")
def ocr(name):
    if name not in {
        "menu-ocr.mjs",
        "ocr/menu-worker.js",
        "ocr/eng-best-int-1.0.0.b64",
        "ocr/tesseract-core-6.0.0-lstm.js",
    }:
        abort(404)
    return send_from_directory(ROOT / "web/inflammation", name)


@bp.get("/<any(library,journal,timeline,trends,insights):tab>")
@bp.get("/library/recipe/<slug>")
def shortcut(tab=None, slug=None):
    target = (
        "library/recipe/" + slug if slug else "trends" if tab == "timeline" else tab
    )
    if not DEST.fullmatch(target):
        abort(404)
    return redirect("/patient/studio/#" + target, 303)


@bp.route("/api/journal", methods=["GET", "PUT"])
def journal():
    with connection(g.actor) as db:
        if request.method == "PUT":
            return studio_journal.save(db, g.actor, request.json)
        data = studio_journal.load(db, g.actor)[0]
    resp = jsonify(data)
    resp.headers["X-Avocado-Journal"] = str(g.actor)
    return resp


@bp.put("/api/account/name")
def account_name():
    name = request.json.get("name")
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80:
        abort(400)
    with connection(g.actor) as db:
        db.execute(
            """INSERT INTO studio_preferences(account_id,display_name) VALUES(actor(),%s)
                   ON CONFLICT(account_id) DO UPDATE SET display_name=excluded.display_name""",
            (name.strip(),),
        )
    return {"name": name.strip()}


def profile_state(args, *, review=False):
    with connection(g.actor) as db:
        data, roster, native = studio_journal.load(db, g.actor)
        key = args.get("profile")
        published = None
        if review and key in roster:
            profile = roster[key]
            _, articles, _ = ai.context(db, profile)
            scope = ai.evidence_scope(profile, articles)
            report = db.execute(
                """SELECT payload,generated_at FROM reports WHERE profile_id=%s
                         AND payload->>'scope'=%s ORDER BY generated_at DESC LIMIT 1""",
                (profile["id"], scope),
            ).fetchone()
            if report:
                included = {
                    row["id"]
                    for row in db.execute(
                        "SELECT id FROM entries WHERE profile_id=%s AND updated_at<=%s",
                        (profile["id"], report["generated_at"]),
                    )
                }
                entry_ids = {
                    str(uid): rid
                    for (p, rid), uid in native.items()
                    if p == key and uid in included
                }
                observations = [
                    dict(text=o["text"], ids=[entry_ids[i] for i in o["entry_ids"]])
                    for o in report["payload"].get("observations", [])
                    if all(i in entry_ids for i in o["entry_ids"])
                ]
                published = dict(
                    at=report["generated_at"].isoformat(),
                    entries=list(entry_ids.values()),
                    observations=observations,
                )

    key = args.get("profile")
    if key not in data["state"]["profiles"]:
        abort(404)
    if "revision" in args and args["revision"] != data["revision"]:
        abort(409)
    state = data["state"]
    return {
        "initialized": True,
        "publishedReview": published,
        "profile": key,
        "profiles": {key: state["profiles"][key]},
        **studio_journal.sections(state, key),
        **{
            k: {key: state[k][key]}
            for k in studio_journal.MAPS
            if key in state.get(k, {})
        },
        "entries": [r for r in state["entries"] if r["p"] == key],
    }


@bp.post("/api/live/<any(session,analyze,'food-database','food-graph',text,voice,meal):operation>")
def live(operation):
    data = request.json
    state = profile_state(data)  # Require access to the requested journal for every voice, text and meal operation.
    if operation == "voice":
        return live_voice.session(data, state.get("threads", []))
    if operation == "food-graph":
        return food_graph.lookup({k: v for k, v in data.items() if k != "profile"})
    if operation == "meal":
        return meal_specialist.plan(data)
    if operation == "session":
        return gemini.token()
    if operation in ("analyze", "food-database") and data.get("stream") is True:
        return gemini.cancellable_response(operation, data)
    if operation == "analyze":
        return gemini.analyze(data)
    if operation == "food-database":
        return food_graph.supplement(gemini.food_database(data), data)
    return gemini.text_turn(data)


@bp.get("/patient/studio/live-pcm.mjs")
def live_audio_processor():
    return send_from_directory(ROOT / "patient-studio", "live-pcm.mjs")


@bp.get("/api/insights")
def insights():
    args = request.args.to_dict()
    return action("insights", args, profile_state(args, review=True))


@bp.post('/api/assistant/<any("home-card","personal-agent"):role>')
def assistant(role):
    args = request.json
    return action(
        role, args, profile_state(args, review=role == "personal-agent"), GUIDANCE
    )


@bp.get("/api/library/<any(starters,reference,catalog,item,similar,foods):view>")
def library_get(view):
    q = request.args.get("q", "")[:180]
    if view == "foods":
        return {"foods": studio_food.foods(q)}
    if view == "item":
        return recipe(request.args.get("id", ""))
    if view == "similar":
        return [
            r["slug"]
            for r in food.service("patient-library/query", {"q": q, "limit": 20})[
                "items"
            ]
        ]
    if view == "catalog":
        return food.service("patient-library/query", {"limit": 20})
    return food.service("patient-library/" + view)


@bp.get("/api/library/linked-recipes/<uuid:identity>")
def linked_recipes(identity):
    record = food.get("/" + str(identity))
    return {"items": [{"slug": row["id"], "title": row["name"]}
                      for row in record.get("used_in", [])]}


@bp.post("/api/library/confirmed-log")
def confirmed_log():
    return studio_food.confirmed_log(request.json)


@bp.post("/api/library/food-companion")
def food_companion():
    return food.ask_companion(request.json)


@bp.get("/api/library/starter-identity")
def starter_identity():
    starter_id = request.args.get("id")
    starter = next((row for row in food.service("patient-library/starters")
                    if row["id"] == starter_id), None)
    if not starter:
        abort(404)
    candidates = food.get("", {"q": starter["title"]})["items"]
    for row in candidates:
        if row.get("recipe_ref") and row["name"].casefold() == starter["title"].casefold():
            record = food.service("recipes/" + row["recipe_ref"])
            if record.get("source_record_id") == "starter/" + starter_id:
                return {"id": record["food_id"]}
    return {"id": None}


@bp.get("/api/library/food/<kind>/<ident>")
def ingredient(kind, ident):
    return studio_food.lookup(kind, ident)


@bp.get("/api/recipes/search")
def recipe_search():
    return food.service(
        "patient-library/foodhero", {"q": request.args.get("q", "")[:180]}
    )


@bp.get("/api/recipes/<slug>")
def recipe(slug):
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,180}", slug):
        abort(404)
    return food.service("recipes/" + slug)


@bp.post(
    "/api/library/<any(recommend,discuss,draft,interpret,snapshot,inflammation,serving):view>"
)
def library_post(view):
    args = request.json
    if view == "serving":
        return studio_food.serving(args)
    return action(
        view, args, profile_state(args) if view == "recommend" else None, GUIDANCE
    )


def feedback(data):
    try:
        ident = UUID(data["id"])
    except (ValueError, TypeError, KeyError):
        abort(400)
    if (
        not isinstance(data.get("comment"), str)
        or not 1 <= len(data["comment"].strip()) <= 2000
        or len(json.dumps(data)) > 14000
    ):
        abort(400)
    with connection(g.actor) as db:
        db.execute(
            "INSERT INTO studio_feedback VALUES(%s,actor(),%s) ON CONFLICT DO NOTHING",
            (ident, Jsonb(data)),
        )


@bp.post("/api/knowledge/answer-report")
def report():
    feedback(request.json)
    return {"ok": True}


@bp.route("/knowledge", methods=["GET", "POST"])
def knowledge():
    slug = request.args.get("article")
    if not slug:
        return Response(
            action(
                "knowledge-index",
                {"q": request.args.get("q", "")[:160]},
                cards=GUIDANCE,
            ),
            mimetype="text/html",
        )
    version = request.args.get("version")
    card = next(
        (
            c
            for c in GUIDANCE
            if c["id"] == slug and (not version or c["version"] == version)
        ),
        None,
    )
    if not card:
        abort(404)
    if request.method == "POST":
        if request.args.get("ask") == "1":
            q = request.form.get("question", "").strip()
            if not 1 <= len(q) <= 400:
                abort(400)
            return redirect(
                "/patient/studio/#ask-knowledge?"
                + urlencode({"q": q, "article": slug, "version": card["version"]}),
                303,
            )
        if request.args.get("suggest") != "1":
            abort(400)
        feedback(
            {**request.form.to_dict(), "article": slug, "version": card["version"]}
        )
        return redirect(
            "/knowledge?"
            + urlencode({"article": slug, "version": card["version"], "submitted": 1}),
            303,
        )
    args = dict(
        feedbackId=str(uuid4()) if request.args.get("suggest") == "1" else None,
        submitted="submitted" in request.args,
    )
    return Response(
        action("knowledge-article", args, cards=[card]), mimetype="text/html"
    )

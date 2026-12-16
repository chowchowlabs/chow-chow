"""Loopback-only synthetic user exercise. Use a separate process and directory from the reference viewer."""

import argparse
import copy
import json
import mimetypes
import os
from http.server import HTTPServer
from pathlib import Path
from secrets import token_urlsafe
from urllib.parse import urlsplit

from meal import DEFAULT_MODEL, MODELS, Meal, haiku, local_parser
from meal_sources import Sources
from personal import Journal
from retrieval import Graph
from view import FILES, HERE, Handler

ASSETS = {
    **FILES,
    "/": HERE / "meal.html",
    "/meal.mjs": HERE / "meal.mjs",
    "/meal.css": HERE / "meal.css",
}


class Lab:
    def __init__(self, sources, journal, model=DEFAULT_MODEL, *, enable_haiku=False):
        self.enable_haiku = enable_haiku
        self.model = model
        self.parser = local_parser(model)
        self.sources = sources
        self.owner = journal
        self.drafts = {}

    def home(self):
        return {
            "user": self.owner.user,
            "haiku": self.enable_haiku,
            "model": self.model,
            "entries": self.owner.history(),
            "memories": self.owner.memories(),
        }

    def process(self, body):
        kind = body["action"]
        text = body.get("text", "")
        if not isinstance(text, str) or len(text) > 420:
            raise ValueError("Please shorten the description.")
        if kind == "forget":
            self.owner.forget(int(body["food"]), body["term"], body["unit"])
            return self.home()
        if kind in ("start", "repeat"):
            cloud = body.get("haiku", False)
            if type(cloud) is not bool or (
                cloud and (not self.enable_haiku or kind != "start")
            ):
                raise ValueError("Haiku is unavailable for this action.")
            session = Meal(
                self.sources,
                self.owner,
                haiku if cloud else self.parser,
                goal=body.get("goal", "kcal"),
                quick=body.get("quick", False),
            )
            data = (
                session.start(text)
                if kind == "start"
                else session.repeat(int(body["meal"]))
            )
        else:
            token = body["token"]
            if token not in self.drafts:
                raise ValueError("This draft has expired. Start a new meal.")
            previous = self.drafts[token]
            if kind == "save":
                self.owner.save(token, previous.title, previous.snapshot())
                del self.drafts[token]
                return self.home()
            if kind not in ("answer", "replace"):
                raise ValueError("Unknown action")
            # Invalid or duplicate replies must not mutate a previous draft.
            session = copy.copy(previous)
            session.items = copy.deepcopy(previous.items)
            session.trace = previous.trace[:]
            session.token = token_urlsafe(20)
            data = (
                session.answer(text)
                if kind == "answer"
                else session.replace(int(body["index"]), text)
            )
            del self.drafts[token]
        if len(self.drafts) >= 24:
            self.drafts.pop(next(iter(self.drafts)))
        self.drafts[session.token] = session
        return data


class TestUserHandler(Handler):
    def do_GET(self):
        if not self.valid():
            return self.send(403, {})
        path = urlsplit(self.path).path
        if path == "/history":
            return self.send(200, self.server.lab.home())
        if path in ASSETS:
            file = ASSETS[path]
            return self.send(
                200,
                file.read_bytes(),
                mimetypes.guess_type(file)[0] or "application/octet-stream",
            )
        return self.send(404, {})

    def do_POST(self):
        if (
            not self.valid()
            or self.headers.get("Origin") != "http://" + self.headers["Host"]
            or self.path != "/meal"
            or self.headers.get_content_type() != "application/json"
        ):
            return self.send(403, {})
        try:
            n = int(self.headers.get("Content-Length", 0))
            if not 1 <= n <= 4096:
                return self.send(400, {})
            body = json.loads(self.rfile.read(n))
            if not isinstance(body, dict):
                raise TypeError("Expected a meal action.")
            result = self.server.lab.process(body)
            return self.send(200, result)
        except (TypeError, KeyError, IndexError, ValueError) as e:
            return self.send(
                400, {"error": str(e)[:180] or "Please rephrase the meal."}
            )
        except (RuntimeError, OSError):
            return self.send(
                503,
                {"error": "Local evidence or model unavailable. No meal was saved."},
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("root", type=Path)
    parser.add_argument("private", type=Path)
    parser.add_argument("--port", default=18798, type=int)
    parser.add_argument("--model", choices=MODELS, default=DEFAULT_MODEL)
    parser.add_argument(
        "--enable-haiku",
        action="store_true",
        help="Offer Anthropic parsing for individually opted-in synthetic meals",
    )
    args = parser.parse_args()
    if args.enable_haiku:
        if not os.environ.get("ANTHROPIC_API_KEY"):
            parser.error("Haiku requires ANTHROPIC_API_KEY in the server environment")
        try:
            from importlib import import_module

            import_module("companion.ai")
        except ImportError:
            parser.error(
                "Add the repository root to PYTHONPATH and install Companion dependencies"
            )
    if args.private.resolve().is_relative_to(args.root.resolve()):
        parser.error("Use a separate directory for the personal journal")
    with HTTPServer(("127.0.0.1", args.port), TestUserHandler) as server:
        g = Graph(args.root)
        owner = Journal(args.private)
        server.lab = Lab(Sources(g), owner, args.model, enable_haiku=args.enable_haiku)
        try:
            server.serve_forever()
        finally:
            owner.close()
            g.close()

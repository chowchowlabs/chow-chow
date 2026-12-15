"""Loopback-only read-only explorer. The optional planner receives only an explicit question."""

import json
import mimetypes
from argparse import ArgumentParser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from agent import ask
from retrieval import Graph

HERE = Path(__file__).resolve().parent
LAB = HERE.parents[1]
WEB = LAB.parents[1] / "website/assets"
FILES = {
    "/": HERE / "index.html",
    "/view.mjs": HERE / "view.mjs",
    "/view.css": HERE / "view.css",
    "/lab.css": LAB / "lab.css",
    "/components.css": LAB.parents[1] / "studio/patient-studio/components.css",
}
for asset in (
    "theme-tokens.css",
    "chow-chow-mark.svg",
    "barlow-semi-condensed-semibold.woff2",
    "atkinson-hyperlegible-next.woff2",
):
    FILES["/" + asset] = WEB / asset


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def send(self, status, data, mime="application/json"):
        if not isinstance(data, bytes):
            data = json.dumps(data, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
        )
        self.end_headers()
        self.wfile.write(data)

    def valid(self):
        return self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"

    def do_GET(self):
        if not self.valid():
            return self.send(403, {})
        parts = urlsplit(self.path)
        if parts.path in FILES:
            p = FILES[parts.path]
            return self.send(
                200,
                p.read_bytes(),
                mimetypes.guess_type(p)[0] or "application/octet-stream",
            )
        q = parse_qs(parts.query)
        if parts.path == "/search":
            return self.send(200, self.server.graph.search(q.get("q", [""])[0]))
        if parts.path == "/food":
            key = q.get("id", [""])[0]
            if key.isascii() and key.isdigit() and len(key) <= 9:
                return self.send(200, self.server.graph.inspect(int(key)))
        return self.send(404, {})

    def do_POST(self):
        if (
            not self.valid()
            or self.headers.get("Origin") != "http://" + self.headers.get("Host")
            or self.headers.get_content_type() != "application/json"
            or self.path != "/ask"
        ):
            return self.send(403, {})
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if not 1 <= n <= 2048:
                return self.send(400, {})
            q = json.loads(self.rfile.read(n))["question"]
            if not isinstance(q, str) or not 1 <= len(q.strip()) <= 360:
                return self.send(400, {})
            return self.send(200, ask(self.server.graph, q))
        except (KeyError, TypeError, ValueError, OSError, RuntimeError):
            return self.send(
                503,
                {
                    "error": "The local agent could not verify an answer. Try searching by food name."
                },
            )


if __name__ == "__main__":
    parser = ArgumentParser()
    parser.add_argument("root")
    parser.add_argument("--port", type=int, default=18796)
    args = parser.parse_args()
    with HTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.graph = Graph(args.root)
        try:
            server.serve_forever()
        finally:
            server.graph.close()

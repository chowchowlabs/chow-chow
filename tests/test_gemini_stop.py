import subprocess
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch

from companion import gemini


class StalledUpstream(BaseHTTPRequestHandler):
    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length", "0")))
        self.server.started.set()
        self.connection.settimeout(5)
        if self.connection.recv(1) == b"":
            self.server.disconnected.set()

    do_GET = do_POST


class StopTests(unittest.TestCase):
    def test_closing_each_response_closes_its_pending_upstream_socket(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), StalledUpstream)
        server.started = threading.Event()
        server.disconnected = threading.Event()
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        root = f"http://127.0.0.1:{server.server_port}"
        # Route the actual child process to a silent upstream for a deterministic disconnect.
        worker = ("import os, sys; from companion import gemini, gemini_worker; "
                  f"gemini.ROOT = {root!r}; os.environ['FOOD_DATABASE_URL'] = {root!r}; "
                  "os.environ['GEMINI_API_KEY'] = 'test'; gemini_worker.main(sys.argv[1])")
        spawn = subprocess.Popen

        def local_worker(args, **options):
            return spawn([args[0], "-c", worker, args[-1]], **options)

        for operation, data in (("text", {}), ("analyze", {"source": "description", "plate": "one apple"}),
                                ("food-database", {"food": "apple", "keyword": "apple"})):
            with self.subTest(operation=operation), patch.object(gemini.subprocess, "Popen", local_worker):
                server.started.clear()
                server.disconnected.clear()
                response = gemini.cancellable_response(operation, data)
                try:
                    next(response.response)
                    next(response.response)
                    self.assertTrue(server.started.wait(3))
                finally:
                    response.close()
                self.assertTrue(server.disconnected.wait(1))

"""Disposable PostgreSQL archive. No host ports, mounts or application credentials."""
import base64
import json
import os
import secrets
import subprocess
import threading
import time
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def docker(*args, **kwargs):
    return subprocess.run(["docker", *args], check=True, capture_output=True,
                          text=True, timeout=60, **kwargs).stdout.strip()


class Archive:
    def __init__(self, container):
        self.container = container
        self.lock = threading.Lock()
        seed = (ROOT / "reference.json").read_bytes()
        data = json.loads(seed)
        self.candidates = {row["id"] for row in data["recipes"][data["initialCount"]:]}
        self.sql((ROOT / "archive.sql").read_text(), "release_b64=" + base64.b64encode(seed).decode())

    def sql(self, statement, *variables):
        params = [arg for pair in (("-v", v) for v in variables) for arg in pair]
        return docker("exec", "-i", "-u", "postgres", self.container, "psql",
                      "-XAtq", "-v", "ON_ERROR_STOP=1", *params, input=statement)

    def snapshot(self, action=None):
        with self.lock:
            statement = ""
            variables = []
            if action == {"reset": True}:
                statement = "DELETE FROM addition;"
            elif action is not None:
                if (not isinstance(action, dict) or set(action) != {"add"} or
                        not isinstance(action["add"], str) or action["add"] not in self.candidates):
                    raise ValueError("Unknown archive recipe")
                statement = "INSERT INTO addition(recipe_id) VALUES (:'recipe') ON CONFLICT DO NOTHING;"
                variables.append("recipe=" + action["add"])
            return self.sql("BEGIN; " + statement + " SELECT snapshot FROM archive; COMMIT;",
                            *variables).encode()


@contextmanager
def local_archive():
    endpoint = os.getenv("DOCKER_HOST") or docker("context", "inspect", "--format",
                                                  "{{.Endpoints.docker.Host}}")
    if not endpoint.startswith("unix://"):
        raise RuntimeError("Select a local Docker socket for this experiment.")
    container = docker("run", "--rm", "-d", "--network", "none", "-e", "POSTGRES_PASSWORD",
                       "--label", "chow-chow.experiment=food-graph", "postgres:17-alpine",
                       env={**os.environ, "POSTGRES_PASSWORD": secrets.token_urlsafe()})
    try:
        for _ in range(120):
            # During initialization PID 1 is the entrypoint, not the final database.
            if docker("exec", container, "cat", "/proc/1/comm") == "postgres":
                try:
                    docker("exec", container, "pg_isready", "-U", "postgres")
                    break
                except subprocess.CalledProcessError:
                    pass
            time.sleep(0.2)
        else:
            raise RuntimeError("The isolated PostgreSQL container did not start.")
        yield Archive(container)
    finally:
        docker("stop", "--time", "5", container)

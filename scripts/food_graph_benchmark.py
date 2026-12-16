"""Compare authenticated catalog searches and graph requests on a disposable journal."""

import json
import math
import os
import statistics
import time
from pathlib import Path

from companion.web import app

CASES = [
    ("banana", None),
    ("laung", {"intent": "identify"}),
    ("sour cream", {"intent": "replace", "dish": "taco"}),
    ("chicken broth", {"intent": "replace", "dish": "soup"}),
    ("canned tomato", {"intent": "pair"}),
    ("extra large eggs", {"intent": "identify"}),
    ("ghee", {"intent": "compare", "other": "olive oil", "nutrient": "fat"}),
]
ORIGIN = {"Origin": "http://localhost"}


def fixture():
    if (
        os.getenv("PGHOST") != "127.0.0.1"
        or os.getenv("CHOW_TEST_FIXTURE") != "1"
        or not os.getenv("CHOW_GRAPH_ROOT")
    ):
        raise ValueError("Use a disposable local fixture and a graph snapshot")
    client = app.test_client()
    code = Path(os.environ["CHOW_TEST_CODE_FILE"]).read_text().strip()
    login = client.post("/join", data={"code": code}, headers=ORIGIN)
    assert login.status_code == 303
    state = client.get("/api/journal").get_json()["state"]
    assert not state["entries"]
    return client, state["profile"]


def measure(rounds=20):
    client, profile = fixture()
    report = {}
    for food, task in CASES:
        samples = {"catalog": [], "hybrid": []}
        row = {}
        for i in range(rounds + 1):
            for route in list(samples) if i % 2 == 0 else reversed(samples):
                graph = route == "hybrid" and task
                start = time.perf_counter()
                if graph:
                    res = client.post(
                        "/api/live/food-graph",
                        headers=ORIGIN,
                        json={"food": food, "profile": profile, **task},
                    )
                else:
                    res = client.get("/api/library/foods", query_string={"q": food})
                ms = (time.perf_counter() - start) * 1000
                assert res.status_code == 200, res.status_code
                if i:
                    samples[route].append(ms)
                elif graph:
                    result = res.get_json()
                    assert result["status"] in ("found", "phrase_only"), result
                    row["trail"] = result["trail"]
                    row["first_ms"] = round(ms, 1)
                elif route == "catalog":
                    row["top"] = [f["name"] for f in res.get_json()["foods"][:1]]
        for route, timings in samples.items():
            row[route] = {
                "n": rounds,
                "median_ms": round(statistics.median(timings), 1),
                "p95_ms": round(sorted(timings)[math.ceil(0.95 * rounds) - 1], 1),
            }
        report[food] = row
    assert not client.get("/api/journal").get_json()["state"]["entries"]
    return report


if __name__ == "__main__":
    print(json.dumps(measure(), indent=2))

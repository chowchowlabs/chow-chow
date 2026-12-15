"""Replay one perfect weight answer on synthetic pairs from held-out websites."""

import json
import sys
from collections import defaultdict
from itertools import combinations
from statistics import fmean

from meal_sources import Sources
from priority import rank
from retrieval import Graph


def compare(graph):
    # Use only previously mapped FDC proxies. Fit all distributions without the
    # evaluation websites, including the site-count and spread checks.
    records = graph.sql("""
        WITH fit AS (
            SELECT food, unit, count(*) sites, median(g) typical,
                   quantile_cont(g, .1) lo, quantile_cont(g, .9) hi
            FROM conversions WHERE hash(host)%5<>0
            GROUP BY food, unit HAVING sites>=10 AND hi<=2*lo
        )
        SELECT v.host, t.term, v.unit, p.fdc, v.observed, f.typical, f.lo, f.hi
        FROM validation v JOIN fit f USING(food, unit)
        JOIN terms t ON t.id=v.food JOIN proxies p USING(term)
        WHERE hash(v.host)%5=0 ORDER BY v.host,t.term,v.unit
    """)
    sources = Sources(graph)
    by_host = defaultdict(list)
    for host, name, unit, fdc, observed, typical, low, high in records:
        key = 400000000 + fdc
        energy = sources.nutrients(key).get("kcal")
        if energy is None:
            continue
        row = {
            "id": key,
            "qty": 1,
            "term": name,
            "unit": unit,
            "evidence": {"low": low, "median": typical, "high": high},
        }
        by_host[host].append((row, abs(observed - typical) * energy / 100))

    questions = [
        {"kind": "amount", "pos": i, "choices": ["Confirm estimate", "Leave unknown"]}
        for i in range(2)
    ]
    scores = []
    pairs = 0
    for observations in by_host.values():
        trials = []
        for (left, a), (right, b) in combinations(observations, 2):
            if left["id"] == right["id"]:
                continue
            order = rank(questions, [left, right], sources, "kcal", 1)
            # Asking the first food leaves only the second food's error.
            residual = b if order[0][0]["pos"] == 0 else a
            if order[0][1]["priority"] == order[1][1]["priority"]:
                residual = (a + b) / 2  # average both possible input orders
            trials.append(((a + b) / 2, residual, min(a, b)))
        if trials:
            pairs += len(trials)
            scores.append(tuple(map(fmean, zip(*trials))))
    if not scores:
        raise ValueError("No comparable held-out pairs.")
    random, planned, oracle = map(fmean, zip(*scores))
    return {
        "hosts": len(scores),
        "pairs": pairs,
        "random_remaining_kcal": random,
        "planner_remaining_kcal": planned,
        "oracle_remaining_kcal": oracle,
        "improved_hosts": sum(p < r for r, p, _ in scores),
        "worse_hosts": sum(p > r for r, p, _ in scores),
    }


if __name__ == "__main__":
    graph = Graph(sys.argv[1])
    try:
        print(json.dumps(compare(graph), indent=2))
    finally:
        graph.close()

"""Check the pinned release without changing the graph or contacting a service."""

import sys

from api import Explorer
from load import INFERRED, RAW

g = Explorer(sys.argv[1])
for table, (key, _) in {**RAW, **INFERRED}.items():
    pattern = "(n:Food)" if table == "Food" else f"(:Food)-[r:{table}]->(:Food)"
    actual = g.conn.execute("MATCH " + pattern + " RETURN count(*)").get_next()[0]
    assert actual == g.stats[key], (table, actual, g.stats[key])


def lookup(text, kind="label"):
    return g.search(text, kind, 0)["items"][0]


catsup = lookup("catsup")
ketchup = lookup("ketchup")
evidence = g.inferred(catsup["id"])[0]
assert evidence["node"]["id"] == ketchup["id"]
assert {r["title"] for r in evidence["reasons"]} == {
    "Paired wording",
    "Similar context",
}
example = evidence["reasons"][0]["source"]
assert g.node(example)["kind"] == "web"
assert g.raw(catsup["id"], 0) != g.raw(catsup["id"], 1)
assert g.node(274401010)["name"] == "Ketchup"
assert [r["relation"] for r in g.raw(274401010, 0)["items"]][:2] == [
    "Contains",
    "Contains",
]
assert any(
    r["relation"] == "Used in" and r["node"]["id"] == 274401010
    for r in g.raw(300011935, 0)["items"]
)
assert g.raw(400168556, 0)["items"][0]["relation"] == "Cited by"
assert not g.search("nonexistent' OR 1=1 --", "all", 0)["items"]
for query in ["haldi", "EVOO", "scallions"]:
    assert any(
        r["relation"] == "Paired wording" for r in g.inferred(lookup(query)["id"])
    )
print(
    "Verified graph counts, search, direction, paging and evidence on",
    g.stats["release"],
)

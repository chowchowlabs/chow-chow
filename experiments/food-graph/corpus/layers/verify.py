"""Snapshot assertions. No application credentials, network, or model needed."""

import json
import math
import sys
from pathlib import Path

from common import digest
from retrieval import Graph


def verify(root):
    root = Path(root)
    g = Graph(root)
    counts = json.loads((root / "counts.json").read_text())
    inputs = json.loads((root / "inputs.json").read_text())
    manifest = json.loads((Path(inputs["release"]) / "manifest.json").read_text())

    def scalar(q):
        return g.sql(q)[0][0]

    try:
        assert (
            scalar("SELECT count(*) FROM interpreted")
            == manifest["counts"]["ingredient_lines"]
        )
        assert scalar("SELECT count(*) FROM recipes") == manifest["counts"]["recipes"]
        assert (
            scalar("SELECT count(*) FROM listings")
            == counts["Food"]
            == scalar("SELECT count(DISTINCT id) FROM listings")
        )
        assert scalar("SELECT count(*) FROM measurements") == counts["HAS_NUTRIENT"]
        assert scalar("SELECT count(*) FROM off_values") == counts["REPORTS"]
        assert scalar("SELECT count(*) FROM accepted") == counts["RESOLVED_TO"]
        assert scalar("SELECT count(*) FROM factors") == 39
        assert (
            scalar("SELECT count(*) FROM measurements ANTI JOIN dictionary USING(nid)")
            == 0
        )
        assert (
            scalar(
                "SELECT count(*) FROM factors JOIN dictionary USING(nid) WHERE factors.unit<>dictionary.unit"
            )
            == 0
        )
        assert (
            scalar(
                "SELECT count(*) FROM (SELECT parent,pos FROM accepted GROUP BY ALL HAVING count(*)>1)"
            )
            == 0
        )
        assert (
            scalar("SELECT count(*) FROM accepted JOIN estimates USING(parent,pos)")
            == 0
        )
        assert (
            scalar(
                "SELECT count(*) FROM totals WHERE covered<>n AND (batch IS NOT NULL OR per_serving IS NOT NULL)"
            )
            == 0
        )
        assert (
            scalar(
                "SELECT count(*) FROM recipe_scores WHERE profiles<>n AND reconstructed_batch IS NOT NULL"
            )
            == 0
        )
        assert (
            scalar(
                "SELECT count(*) FROM hint_quality WHERE verdict='bidirectional candidate'"
            )
            == counts["POSSIBLE_ALIAS"]
        )
        assert scalar("SELECT count(*) FROM coverage WHERE resolved>n") == 0
        assert (
            scalar(
                "SELECT count(*) FROM products WHERE gtin IS NOT NULL AND gtin IS DISTINCT FROM gtin14(code)"
            )
            == 0
        )
        assert scalar("SELECT count(*) FROM products") == 6860360
        assert scalar(
            "SELECT count(*) FROM links WHERE relation='CHECK_SERVING_BASIS'"
        ) == scalar("SELECT count(*) FROM basis_alerts")
        assert (
            scalar(
                "SELECT count(*) FROM listings WHERE ref='00084380958748' OR id=801853096"
            )
            > 0
        )
        assert (
            scalar(
                "SELECT count(*) FROM datasets WHERE sha256 IS NULL OR length(sha256)<>64"
            )
            == 0
        )
        assert scalar("SELECT count(*) FROM wang WHERE status='reproduced'") == 3150
        assert (
            scalar(
                "SELECT count(*) FROM learned WHERE hosts<5 OR grams<low OR grams>high"
            )
            == 0
        )
        assert math.isclose(
            scalar("SELECT sum(term) FROM score_components WHERE code=63107010"),
            -0.27838611,
            abs_tol=1e-7,
        )
        assert g.paths(
            "MATCH (a:Food)-[e:INTERPRETED_AS]->(b:Food) WHERE a.id=$id AND e.pos=3 RETURN b.name,e.declaredGrams",
            6008088,
        ) == [["muir glen organic fire roasted diced tomatoes", 411.068085]]
        assert g.paths(
            "MATCH (a:Food)-[e:POSSIBLE_ALIAS]-(b:Food) WHERE a.id=$id AND b.name='turmeric powder' RETURN e.support",
            101879700,
        ) == [[821]]
        assert g.paths(
            "MATCH (a:Food)-[e:CHECK_SERVING_BASIS]-(b:Food) WHERE a.id=$id RETURN b.id",
            801853096,
        ) == [[900105942]]
        assert not g.paths(
            "MATCH (a:Food)-[e:BATCH_NUTRIENT]->(b:Nutrient) WHERE a.id=$id RETURN b.name LIMIT 1",
            22000537,
        )
        print(
            "Verified",
            sum(v for k, v in counts.items() if not k.isupper()),
            "nodes and",
            sum(v for k, v in counts.items() if k.isupper()),
            "relationships",
        )
        print("Source manifest", digest(Path(inputs["release"]) / "manifest.json"))
        for q in [
            "SELECT verdict,count(*) FROM hint_quality GROUP BY 1",
            "SELECT count(*),countif(covered=n) FROM estimate_coverage",
            "SELECT count(*),median(error),avg((error<=0.20)::int) FROM validation",
            "SELECT count(*),count(reconstructed_batch),count(matched_batch) FROM recipe_scores",
            "SELECT count(*),countif(usda>0 AND off_count>0) FROM barcode",
            "SELECT count(*) FROM basis_alerts",
        ]:
            print(g.sql(q))
    finally:
        g.close()


if __name__ == "__main__":
    verify(sys.argv[1])

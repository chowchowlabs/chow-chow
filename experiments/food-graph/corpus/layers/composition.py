"""Compare an observed survey profile with the ingredients listed for its recipe."""

from derive import breakdown


def inputs(graph, key):
    return graph.paths(
        """MATCH (a:Food)-[r:CONTAINS]->(b:Food) WHERE a.id=$id
        RETURN b.id,b.name,r.grams,r.retention,r.moisture,r.pos ORDER BY r.pos LIMIT 101""",
        key,
    )


def describe(graph, key):
    """The parent's own measurement wins. Expand one level for explanation only."""
    parts = inputs(graph, key)
    if not parts or len(parts) > 100:
        return []
    ids = [key, *(p[0] for p in parts)]
    amounts = graph.sql(
        """SELECT food,nid,min(amount) FROM measurements WHERE food IN (SELECT unnest(?))
       AND nid IN ('survey:208','survey:203','survey:307') GROUP BY food,nid
       HAVING min(amount)=max(amount) AND min(amount)>=0 AND isfinite(max(amount))""",
        ids,
    )
    profiles = {}
    for food, nid, value in amounts:
        profiles.setdefault(food, {})[nid] = value
    rows = []
    if key in profiles:
        measured = breakdown(key, 100, profiles.get, lambda _: None)[0][2]
        for nid, title, unit in [
            ("survey:208", "energy", "kcal"),
            ("survey:203", "protein", "g"),
            ("survey:307", "sodium", "mg"),
        ]:
            if nid in measured:
                rows.append(
                    {
                        "text": f"USDA profile · {measured[nid]:g} {unit} {title} per 100 g.",
                        "ids": [key],
                    }
                )
    entirely_weighed = all(
        g is not None and 0 < g < float("inf") for _, _, g, *_ in parts
    )
    if entirely_weighed:
        grams = sum(p[2] for p in parts)
        rows.append(
            {
                "text": f"The survey formula lists {grams:g} g of inputs. The food’s own nutrient profile takes priority. Ingredient amounts below explain the formula and are never added to that profile.",
                "ids": [key],
            }
        )
    for child, name, g, retention, moisture, pos in parts:
        mass = f"{g:g} g" if g is not None else "unknown mass"
        detail = ""
        if entirely_weighed and child in profiles and "survey:208" in profiles[child]:
            detail = f" · {g * profiles[child]['survey:208'] / 100:.2f} kcal before adjustments"
        if retention or moisture:
            detail += " · cooking adjustment recorded"
        rows.append({"text": f"Input {pos} · {mass} {name}{detail}", "ids": [child]})
    return rows


def audit(root):
    import json
    from pathlib import Path

    from common import connect

    root = Path(root)
    base = Path(json.loads((root / "inputs.json").read_text())["archive"])
    d = connect(root, readonly=True)
    try:
        d.execute(
            "ATTACH '"
            + str(base / "work.duckdb").replace("'", "''")
            + "' AS raw (READ_ONLY)"
        )
        return d.execute("""
        WITH energy AS (SELECT food,min(amount) kcal FROM measurements WHERE nid='survey:208'
             GROUP BY food HAVING min(amount)=max(amount) AND min(amount)>=0 AND isfinite(max(amount))),
        inputs AS (SELECT 200000000+food_code parent,
                  CASE WHEN child_kind='food' THEN 200000000 ELSE 300000000 END+child_code child,*
            FROM raw.components),
        batch AS (SELECT parent,count(*) n,bool_or(child_kind='food') nested,
            bool_and(coalesce(retention_code,0)=0 AND coalesce(moisture_change_pct,0)=0) unadjusted,
            sum(recipe_input_g) grams,countif(kcal IS NOT NULL AND recipe_input_g>0) covered,
            sum(recipe_input_g*kcal/100 ORDER BY seq) input_energy
            FROM inputs LEFT JOIN energy ON child=food GROUP BY parent)
        SELECT count(*),countif(nested),countif(covered=n),countif(covered=n AND unadjusted AND abs(grams-100)<.001 AND kcal IS NOT NULL),
           countif(covered=n AND unadjusted AND abs(grams-100)<.001 AND abs(input_energy-kcal)<=1)
        FROM batch LEFT JOIN energy ON parent=food""").fetchone()
    finally:
        d.close()


if __name__ == "__main__":
    import sys

    print(
        "Survey formulas, nested, complete energy inputs, comparable, within 1 kcal",
        audit(sys.argv[1]),
    )

"""Bounded, read-only graph tools. Names and raw lines are data, never queries."""

import re
from functools import lru_cache
from pathlib import Path

import ladybug
from common import connect
from composition import describe

TOOLS = {
    "aliases": "Compare names by parenthetical evidence and recipe context",
    "measure": "Find typical grams per cup, tablespoon or teaspoon",
    "score": "Compare Wang publication with reconstructed factors for one food",
    "nutrition": "Find measured nutrients per 100 g or available recipe servings",
    "barcode": "Inspect label versions and competing calorie declarations by barcode",
    "composition": "Look up the component foods of a USDA survey formula, including prepared dishes",
    "recipe": "Inspect a recipe, missing lines, serving estimates and Wang coverage",
    "neighbors": "Find similar nutrient profiles in one USDA group",
    "variants": "Find recipe variants across websites and potential swaps",
    "package": "Show a package split into food, count and mass",
    "publisher": "Find university recipe publishers and their recipes",
    "unknown": "No supported food question or asks for diagnosis or treatment",
}


def fmt(v):
    return "unavailable" if v is None else f"{v:,.6g}"


def fact(text, *ids):
    return {"text": text, "ids": [int(x) for x in ids if x is not None]}


class Graph:
    def __init__(self, root):
        self.db = connect(root, readonly=True)
        self.has_checks = bool(
            self.db.execute(
                "SELECT 1 FROM duckdb_tables() WHERE table_name='basis_alerts'"
            ).fetchone()
        )
        self.graph = ladybug.Database(
            str(Path(root) / "food.lbug"),
            read_only=True,
            buffer_pool_size=1024**3,
            max_num_threads=3,
        )
        self.c = ladybug.Connection(self.graph)
        self.c.set_query_timeout(7000)
        self.search = lru_cache(maxsize=128)(self.search)

    def close(self):
        self.c.close()
        self.graph.close()
        self.db.close()

    def sql(self, q, *args):
        return self.db.execute(q, args).fetchall()

    def paths(self, q, k):
        return self.c.execute(q, {"id": int(k)}).get_all()

    def search(self, term, tool="all"):
        term = " ".join(term.split())[:140]
        if not term:
            return []
        if re.fullmatch(r"\d{8}|\d{12,14}", term):
            return self.sql(
                """SELECT p.id,l.name,p.src||' · '||coalesce(p.observed,'undated') FROM products p JOIN listings l ON l.id=p.id
                WHERE p.gtin=gtin14(?) ORDER BY p.observed DESC NULLS LAST,p.id DESC LIMIT 12""",
                term,
            )
        if tool == "publisher":
            return self.sql(
                """SELECT min(id),publisher,'publisher' FROM publishers WHERE contains(lower(publisher),lower(?)) GROUP BY publisher ORDER BY count(*) DESC LIMIT 8""",
                term,
            )
        groups = {
            "aliases": "kind IN ('label','parsed')",
            "measure": "kind IN ('label','parsed')",
            "score": "kind='Wang S1'",
            "neighbors": "kind='fdc'",
            "recipe": "id<100000000",
            "composition": "kind='survey'",
            "package": "kind IN ('parsed','label')",
            "variants": "kind IN ('label','parsed')",
            "nutrition": "kind IN ('USDA 2017–18','fdc','CNF','survey','starter','Avocado kitchen','input')",
        }
        restrict = groups.get(tool, "true")
        if tool in ("variants", "measure", "aliases", "neighbors", "package"):
            table = {
                "variants": "SELECT x id FROM swaps UNION SELECT y FROM swaps",
                "measure": "SELECT food id FROM learned",
                "aliases": "SELECT x id FROM evidence UNION SELECT y FROM evidence",
                "neighbors": "SELECT a id FROM nutrient_neighbors",
                "package": "SELECT food id FROM package_evidence WHERE declared_g>0",
            }[tool]
            restrict += " AND id IN (" + table + ")"
        order = """ ORDER BY (term=norm(?)) DESC,kind IN ('starter','Avocado kitchen') DESC,
           starts_with(term,norm(?)) DESC, freq DESC,length(name),id LIMIT 14"""
        base = f"SELECT id,name,kind FROM listings WHERE {restrict} AND "
        rows = self.sql(base + "term=norm(?)" + order, term, term, term)
        if rows and tool != "all":
            return rows
        words = re.findall(r"[^\W_]+", term.lower())[:8]
        if not words:
            return []
        other = self.sql(
            base + " AND ".join("contains(term,?)" for w in words) + order,
            *words,
            term,
            term,
        )
        if tool == "all":
            named = self.sql(
                """SELECT DISTINCT l.id,l.name,l.kind FROM aliases a JOIN listings l ON a.food=l.id
             WHERE norm(a.term)=norm(?) ORDER BY l.id LIMIT 6""",
                term,
            )
            return list(dict.fromkeys(rows + named + other))[:20]
        return other

    def inspect(self, key, tool="all"):
        hits = self.paths(
            "MATCH (a:Food) WHERE a.id=$id RETURN a.name,a.kind,a.ref,a.url", key
        )
        if not hits:
            return []
        name, kind, ref, url = hits[0]
        facts = [fact(f"{name} · {kind}" + (f" · {ref}" if ref else ""), key)]
        if url and url.startswith(("https://", "http://")):
            facts[0]["url"] = url
        if kind in ("label", "parsed"):
            if tool in ("aliases", "all"):
                for other, label, support, why in self.paths(
                    """MATCH (a:Food)-[r:POSSIBLE_ALIAS]-(b:Food)
                    WHERE a.id=$id RETURN b.id,b.name,r.support,r.evidence ORDER BY r.support DESC LIMIT 4""",
                    key,
                ):
                    pair = self.sql(
                        "SELECT example,example_id,hosts,forward_count,reverse_count FROM evidence WHERE x=least(?,?) AND y=greatest(?,?)",
                        key,
                        other,
                        key,
                        other,
                    )
                    example, ex, hosts, fwd, rev = pair[0]
                    if key > other:
                        fwd, rev = rev, fwd
                    facts.append(
                        fact(
                            f"Possible alias for {label}. The archive has {support:,} recipes across {hosts} hosts. {fwd} put “{name}” first and {rev} put “{label}” first. Search clue only.",
                            key,
                            other,
                            ex,
                        )
                    )
                    title, url = self.sql(
                        "SELECT name,url FROM recipes WHERE id=?", ex
                    )[0]
                    line = fact(f"“{example}” appears in {title}.", ex)
                    if url and url.startswith(("https://", "http://")):
                        line["url"] = url
                    facts.append(line)
                if tool in ("aliases", "all"):
                    for label, other, score, shared in self.paths(
                        """MATCH (a:Food)-[r:CONTEXT]-(b:Food) WHERE a.id=$id
                      RETURN b.name,b.id,r.score,r.shared ORDER BY r.score DESC LIMIT 2""",
                        key,
                    ):
                        facts.append(
                            fact(
                                f"{label} shares {shared} context labels with {name} (similarity {score:.3f}). This alone cannot establish identity.",
                                key,
                                other,
                            )
                        )
            if tool in ("measure", "all"):
                for unit, g, lo, hi, n, lines, ex in self.paths(
                    """MATCH (a:Food)-[r:LEARNED_MASS]->(b:Unit) WHERE a.id=$id
                    RETURN b.id,r.grams,r.p10,r.p90,r.hosts,r.lines,r.exampleId ORDER BY r.hosts DESC""",
                    key,
                ):
                    facts.append(
                        fact(
                            f"One {unit} of {name} has an estimated mass of {g:g} g. The middle 80% of {n} host medians span {lo:g}–{hi:g} g across {lines:,} lines.",
                            key,
                            ex,
                        )
                    )
            if tool in ("variants", "all"):
                for x, y, n, a, b in self.sql(
                    "SELECT x,y,titles,example_a,example_b FROM swaps WHERE x=? OR y=? ORDER BY titles DESC LIMIT 3",
                    key,
                    key,
                ):
                    other = y if key == x else x
                    label, title, h1, h2 = self.sql(
                        "SELECT t.label,r.name,r.host,p.host FROM terms t,recipes r,recipes p WHERE t.id=? AND r.id=? AND p.id=?",
                        other,
                        a,
                        b,
                    )[0]
                    facts.append(
                        fact(
                            f"{name} and {label} occupy the only differing ingredient slot across {n} shared titles. For example, “{title}” appears on {h1} and {h2}. A variant can reflect syndication or branding. Quantities may differ.",
                            key,
                            other,
                            a,
                            b,
                        )
                    )
            if tool in ("package", "all"):
                for rid, raw, label, g in self.sql(
                    "SELECT parent,raw,label,g FROM citations WHERE (food=? OR child=?) AND basis='per package' AND g>0 ORDER BY parent,pos LIMIT 1",
                    key,
                    key,
                ):
                    facts.append(
                        fact(
                            f"“{raw}” → {label}. The package declares {g:.2f} g. Drained or eaten mass remains unknown.",
                            key,
                            rid,
                        )
                    )
        if kind in ("branded", "off"):
            for gtin, market, observed, package in self.paths(
                "MATCH (a:Food)-[r:HAS_GTIN]->(b:Barcode) WHERE a.id=$id RETURN b.id,r.market,r.observed,r.packageText",
                key,
            ):
                n, u, o = self.sql(
                    "SELECT versions,usda,off_count FROM barcode WHERE gtin=?", gtin
                )[0]
                facts.append(
                    fact(
                        f"GTIN {gtin} links {n} records, {u} USDA and {o} Open Food Facts. Selected label dated {observed}, {market or 'market unknown'}, {package or 'size unknown'}.",
                        key,
                    )
                )
                for a, b, x, y, p, e in self.sql(
                    "SELECT a,b,us_kcal,off_kcal,published,edited FROM label_comparison WHERE gtin=?",
                    gtin,
                ):
                    facts.append(
                        fact(
                            f"USDA lists {x:g} kcal per 100 g ({p}). Open Food Facts lists {y:g} kcal per 100 g or ml (edited {e}). Check the package and basis before logging.",
                            a,
                            b,
                        )
                    )
                if self.has_checks:
                    for a, b, g, expected, off in self.sql(
                        "SELECT a,b,serving,expected_serving,off_kcal FROM basis_alerts WHERE gtin=?",
                        gtin,
                    ):
                        facts.append(
                            fact(
                                f"Check the serving basis. A {g:g} g USDA serving works out to {expected:.2f} kcal, close to the {off:g} in the other label’s per-100 field. Verify the original package before logging.",
                                a,
                                b,
                            )
                        )
                for rid, src, date, pkg, serving, unit in self.sql(
                    "SELECT id,src,observed,package,serving,unit FROM products WHERE gtin=? ORDER BY observed DESC NULLS LAST,id DESC LIMIT 5",
                    gtin,
                ):
                    facts.append(
                        fact(
                            f"{src} · {date or 'undated'} · {pkg or 'unspecified package'} · serving {fmt(serving)} {unit or '(unit unconfirmed)'}",
                            rid,
                        )
                    )
        if kind in ("Wang S1", "USDA 2017–18", "survey") and tool in ("score", "all"):
            for desc, pub, rank, survey, n, calc, status in self.sql(
                "SELECT description,fii,ranking,survey_name,n,rebuilt,status FROM wang WHERE code=?",
                int(ref),
            ):
                code = int(ref)
                facts.append(
                    fact(
                        f"{desc} · Wang Table S1 raw FII {pub:.8f} per 100 g. The separate ranking is {fmt(rank)}. Comparison status — {status}.",
                        500000000 + code,
                    )
                )
                if calc is not None:
                    facts.append(
                        fact(
                            f"USDA 2017–18 “{survey}” gives {calc:.8f} across {n} factors. This is a food index, not a prediction of a personal response.",
                            600000000 + code,
                        )
                    )
                    for title, amount, unit, w, base, term in self.paths(
                        """MATCH (a:Food)-[r:CONTRIBUTES]->(b:Factor) WHERE a.id=$id
                        RETURN b.name,r.amount,b.unit,b.weight,b.referenceAmount,r.term ORDER BY abs(r.term) DESC LIMIT 4""",
                        600000000 + code,
                    ):
                        facts.append(
                            fact(
                                f"{title} · {amount:g} {unit} × {w:g} ÷ {base:g} {unit} = {term:+.5f}",
                                600000000 + code,
                            )
                        )
        if tool in ("all", "neighbors") and kind == "fdc":
            for other, label, dist, cat in self.paths(
                """MATCH (a:Food)-[r:SIMILAR_NUTRIENTS]->(b:Food) WHERE a.id=$id
                RETURN b.id,b.name,r.score,r.evidence ORDER BY r.score LIMIT 3""",
                key,
            ):
                facts.append(
                    fact(
                        f"{label} · distance {dist:.3f} across ten nutrient percentiles in {cat}. Similarity alone does not establish a safe swap.",
                        key,
                        other,
                    )
                )
        if kind == "survey" and tool in ("composition", "all"):
            facts.extend(describe(self, key))
        if key < 100000000:
            for n, resolved, servings, high in self.sql(
                "SELECT n,resolved,servings,servings_max FROM coverage JOIN recipes ON id=parent WHERE parent=?",
                key,
            ):
                facts.append(
                    fact(
                        f"{resolved} of {n} lines have a source or reviewed food and mass. "
                        + (
                            "A full total is withheld."
                            if resolved < n
                            else "Totals describe input ingredients before cooking."
                        ),
                        key,
                    )
                )
                if not resolved:
                    for covered, total, kcal, low, high in self.sql(
                        "SELECT covered,n,partial_kcal,low_kcal,high_kcal FROM estimate_coverage WHERE parent=?",
                        key,
                    ):
                        facts.append(
                            fact(
                                f"Exploratory proxies cover {covered}/{total} ingredient lines, about {kcal:,.0f} kcal ({low:,.0f}–{high:,.0f} from mass variation) for those lines only. Ingredient identities remain unverified.",
                                key,
                            )
                        )
                for v, agreed in self.sql(
                    "SELECT reconstructed_batch,agreements FROM recipe_scores WHERE parent=? AND reconstructed_batch IS NOT NULL",
                    key,
                ):
                    facts.append(
                        fact(
                            f"Reconstructed raw Wang formula for the input batch is {v:.5f}. {agreed} of {n} ingredients reproduced their published comparison. This recipe estimate is unvalidated.",
                            key,
                        )
                    )
                for title, value, unit in self.paths(
                    """MATCH (a:Food)-[r:BATCH_NUTRIENT]->(b:Nutrient) WHERE a.id=$id AND b.id IN ['fdc:1008','fdc:1003','fdc:1004','fdc:1005','fdc:1079']
                    RETURN b.name,r.perServing,b.unit ORDER BY b.name""",
                    key,
                ):
                    if value is not None:
                        facts.append(
                            fact(
                                f"{title} · {value:.2f} {unit} per serving ({servings:g} servings)",
                                key,
                            )
                        )
                for target, raw, g in self.sql(
                    "SELECT food,raw,g FROM citations WHERE parent=? AND basis='per package' AND g>0 LIMIT 3",
                    key,
                ):
                    facts.append(
                        fact(
                            f"{raw} · package mass {g:.2f} g before draining",
                            key,
                            target,
                        )
                    )
                for pos, raw, child, target in self.sql(
                    """SELECT i.pos,i.raw,i.child,a.target FROM interpreted i LEFT JOIN accepted a USING(parent,pos)
                     WHERE i.parent=? ORDER BY a.target IS NOT NULL,i.pos LIMIT 14""",
                    key,
                ):
                    facts.append(
                        fact(
                            f"Line {pos} · {raw} · "
                            + ("linked" if target else "unresolved"),
                            child,
                            target,
                        )
                    )
        if (
            tool in ("nutrition", "all")
            and key >= 200000000
            and not (kind == "survey" and len(facts) > 1)
        ):
            for title, value, unit, source in self.paths(
                """MATCH (a:Food)-[r:HAS_NUTRIENT]->(b:Nutrient) WHERE a.id=$id
               AND b.id IN ['fdc:1008','fdc:1003','fdc:1004','fdc:1005','fdc:1079','fdc:1093','survey:208','survey:203','survey:204','survey:205','survey:291','survey:307','cnf:208','cnf:203','cnf:204','cnf:205','cnf:291','cnf:307']
               RETURN b.name,r.per100g,b.unit,r.source ORDER BY b.name LIMIT 9""",
                key,
            ):
                if value is not None and 0 <= value < float("inf"):
                    facts.append(
                        fact(f"{title} · {fmt(value)} {unit} per 100 g · {source}", key)
                    )
                else:
                    facts.append(
                        fact(f"{title} withheld due to an invalid source value.", key)
                    )
        if tool == "all" and kind in (
            "CNF",
            "Wikidata",
            "FoodOn",
            "OFF ingredient",
            "Israel",
            "culinary",
        ):
            names = self.sql(
                "SELECT DISTINCT language,term FROM aliases WHERE food=? AND lower(term)<>lower(?) ORDER BY language,term LIMIT 10",
                key,
                name,
            )
            if names:
                facts.append(
                    fact(
                        "Names in the source · "
                        + ", ".join(f"{v} ({lang})" for lang, v in names),
                        key,
                    )
                )
        if tool == "publisher":
            for publisher, n in self.sql(
                "SELECT publisher,count(*) FROM publishers WHERE publisher=(SELECT publisher FROM publishers WHERE id=?) GROUP BY publisher",
                key,
            ):
                facts.append(
                    fact(
                        f"{publisher} · {n:,} archived recipe records. Source affiliation does not imply validation.",
                        key,
                    )
                )
                for rid, title in self.sql(
                    "SELECT p.id,r.name FROM publishers p JOIN recipes r USING(id) WHERE p.publisher=? ORDER BY p.id LIMIT 4",
                    publisher,
                ):
                    facts.append(fact(title, rid))
        if tool == "all":
            if kind in ("parsed", "label"):
                for rid, title, raw in self.paths(
                    """MATCH (a:Food)<-[r:CONTAINS]-(r0:Food) WHERE a.id=$id RETURN r0.id,r0.name,r.raw LIMIT 3""",
                    key,
                ):
                    facts.append(fact(f"Original line from {title} · {raw}", rid))
            for a, b, rel, method, why in self.sql(
                """SELECT a,b,relation,method,evidence FROM links WHERE (a=? OR b=?) AND relation NOT IN ('POSSIBLE_ALIAS','VARIANT_SWAP','SIMILAR_NUTRIENTS','CHECK_SERVING_BASIS')
              ORDER BY relation,b,a LIMIT 6""",
                key,
                key,
            ):
                other = b if key == a else a
                target = self.paths(
                    "MATCH (a:Food) WHERE a.id=$id RETURN a.name", other
                )[0][0]
                facts.append(fact(f"{rel} · {target} · {method} · {why}", key, other))
        return facts

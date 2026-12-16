"""Source-preserving multilingual names, asserted hierarchies and identifier crosswalks."""

import json
import re
import xml.etree.ElementTree as ET

from common import digest, insert, provenance


def off_terms(text, base, kind):
    for idx, part in enumerate(re.split(r"\n\s*\n", text)):
        terms = []
        parents = []
        wikidata = []
        for line in part.splitlines():
            if m := re.fullmatch(r"([a-z]{2,3}(?:-[A-Za-z]+)?):\s*(.+)", line):
                terms.extend(
                    (m[1], s.strip().replace(r"\,", ","))
                    for s in re.split(r"(?<!\\),", m[2])
                    if s.strip()
                )
            elif m := re.fullmatch(r"<\s*([a-z]{2,3}):\s*(.+)", line):
                parents.append((m[1], m[2].strip()))
            elif m := re.fullmatch(r"wikidata:en:\s*(Q[0-9]+)\s*", line):
                wikidata.append(m[1])
        if terms:
            name = next((s for lang, s in terms if lang == "en"), terms[0][1])
            yield (
                (base + idx, name, kind, terms[0][0] + ":" + terms[0][1], None),
                terms,
                parents,
                wikidata,
            )


def classes(path):
    rdf = "{http://www.w3.org/1999/02/22-rdf-syntax-ns#}"
    for _, el in ET.iterparse(path, events=("end",)):
        if not el.tag.endswith("}Class"):
            continue
        iri = el.get(rdf + "about", "")
        if "/FOODON_" not in iri:
            continue
        labels = []
        parents = []
        deprecated = False
        for sub in el:
            key = sub.tag.rsplit("}", 1)[-1]
            if key == "deprecated" and sub.text == "true":
                deprecated = True
            if key == "subClassOf" and sub.get(rdf + "resource"):
                parents.append(sub.get(rdf + "resource"))
            if key in ("label", "hasExactSynonym") and sub.text:
                labels.append(
                    (
                        key,
                        sub.get("{http://www.w3.org/XML/1998/namespace}lang", "und"),
                        sub.text.strip(),
                    )
                )
        if labels and not deprecated:
            label = next(
                (s for k, lang, s in labels if k == "label" and lang in ("en", "und")),
                labels[0][2],
            )
            yield iri, label, [(lang, s) for _, lang, s in labels], parents
        el.clear()


def build(db, root, sources, aliases, **_):
    manifest = json.loads((aliases / "snapshot.json").read_text())
    for name, src in [
        ("off-ingredients.txt", "openfoodfacts"),
        ("off-categories.txt", "off_categories"),
        ("wikidata.json", "wikidata"),
        ("israel-food-names.json", "israel"),
    ]:
        if digest(aliases / name) != manifest["files"][name]:
            raise ValueError(name)
        provenance(
            db,
            src,
            name,
            manifest["sources"][src],
            aliases / name,
            "ODbL"
            if src.startswith(("off", "openfood"))
            else "CC0"
            if src == "wikidata"
            else "data.gov.il terms",
        )
    ontology = sources / "foodon.owl"
    provenance(
        db,
        "foodon",
        "FoodOn · asserted named classes",
        "https://github.com/FoodOntology/foodon",
        ontology,
        "CC BY 4.0",
    )
    foods = []
    names = []
    parents = []
    codes = []
    edges = []
    for p, base, kind in [
        ("off-ingredients.txt", 720000000, "OFF ingredient"),
        ("off-categories.txt", 725000000, "OFF category"),
    ]:
        for f, terms, ancestors, qids in off_terms(
            (aliases / p).read_text(), base, kind
        ):
            foods.append(f)
            names.extend(
                (
                    f[0],
                    lang,
                    s,
                    "openfoodfacts" if base == 720000000 else "off_categories",
                )
                for lang, s in terms
            )
            parents.extend((f[0], lang, term, kind) for lang, term in ancestors)
            codes.extend((f[0], "Wikidata", qid) for qid in qids)
    for item in json.loads((aliases / "israel-food-names.json").read_text())["result"][
        "records"
    ]:
        key = 730000000 + int(item["Code"])
        foods.append(
            (
                key,
                item["english_name"] or item["shmmitzrach"],
                "Israel",
                str(item["Code"]),
                None,
            )
        )
        if item["shmmitzrach"]:
            names.append((key, "he", item["shmmitzrach"], "israel"))
    for idx, (qid, info) in enumerate(
        sorted(json.loads((aliases / "wikidata.json").read_text()).items())
    ):
        key = 740000000 + idx
        foods.append(
            (
                key,
                info["labels"].get("en") or next(iter(info["labels"].values()), qid),
                "Wikidata",
                qid,
                "https://www.wikidata.org/wiki/" + qid,
            )
        )
        names.extend((key, lang, s, "wikidata") for lang, s in info["labels"].items())
        for tag in ("ndb", "fdc"):
            codes.extend((key, tag, str(code)) for code in info[tag])
    entries = list(classes(ontology))
    ids = {iri: 750000000 + i for i, iri in enumerate(sorted({e[0] for e in entries}))}
    for iri, label, terms, ancestors in entries:
        key = ids[iri]
        foods.append((key, label, "FoodOn", iri.split("/")[-1], iri))
        names.extend((key, lang, s, "foodon") for lang, s in terms)
        edges.extend(
            (key, ids[a], "SUBCLASS_OF", "FoodOn", "asserted named class", None, None)
            for a in ancestors
            if a in ids
        )
    db.execute("""CREATE TEMP TABLE concepts(id BIGINT,name VARCHAR,kind VARCHAR,ref VARCHAR,url VARCHAR);
      CREATE TEMP TABLE parents(id BIGINT,lang VARCHAR,term VARCHAR,kind VARCHAR);
      CREATE TEMP TABLE xrefs(id BIGINT,tag VARCHAR,code VARCHAR)""")
    insert(db, "concepts", foods)
    insert(db, "aliases", names)
    insert(db, "parents", parents)
    insert(db, "xrefs", codes)
    insert(db, "links", edges)
    db.execute("""
    INSERT INTO extra (id,name,kind,ref,url) SELECT * FROM concepts;
    INSERT INTO links
      SELECT DISTINCT p.id,t.id,'SUBCLASS_OF','OFF taxonomy',p.term,NULL,NULL
      FROM parents p JOIN (SELECT kind,language,norm(term) label,min(id) id FROM concepts c JOIN aliases a ON c.id=a.food
       WHERE kind IN ('OFF ingredient','OFF category') GROUP BY ALL HAVING count(DISTINCT id)=1)t
        ON p.kind=t.kind AND p.lang=t.language AND norm(p.term)=t.label WHERE p.id<>t.id;
    INSERT INTO links SELECT DISTINCT a.id,b.id,'EXTERNAL_ID','OFF Wikidata property',a.code,NULL,NULL
      FROM xrefs a JOIN concepts b ON b.kind=a.tag AND b.ref=a.code;
    INSERT INTO links SELECT DISTINCT a.id,400000000+f.fdc_id,'EXTERNAL_ID','Wikidata '||tag,a.code,NULL,NULL
      FROM xrefs a JOIN raw.fdc_foods f ON try_cast(a.code AS BIGINT)=f.fdc_id WHERE tag='fdc'
      UNION ALL SELECT DISTINCT a.id,400000000+f.fdc_id,'NDB_REFERENCE','Wikidata NDB',a.code,NULL,NULL
      FROM xrefs a JOIN raw.fdc_foods f ON try_cast(a.code AS BIGINT)=try_cast(f.ndb AS BIGINT) WHERE tag='ndb' AND f.source='SR Legacy';
    """)
    print(
        db.execute(
            "SELECT kind,count(*),count(DISTINCT id) FROM concepts GROUP BY kind"
        ).fetchall()
    )
    print(
        db.execute("SELECT count(*),count(distinct language) FROM aliases").fetchone()
    )

"""Empirical L2 patterns. None of these edges authorizes nutrition propagation."""

import numpy as np
from common import insert
from scipy.spatial.distance import cdist
from scipy.stats import rankdata


def nutrients(db):
    # Compare only complete profiles within a USDA food group. Percentile scaling
    # prevents a high-magnitude field like sodium from dominating every distance.
    codes = [1008, 1003, 1004, 1005, 1079, 1093, 1092, 1087, 1089, 1258]
    db.execute(
        "CREATE TABLE nutrient_neighbors(a BIGINT,b BIGINT,category VARCHAR,distance DOUBLE)"
    )
    rows = db.execute(
        """SELECT food,category,list(amount ORDER BY nutrient_id)
        FROM (SELECT food,category,try_cast(split_part(nid,':',2) AS INTEGER) nutrient_id,min(amount) amount
              FROM measurements JOIN raw.fdc_foods f ON food=f.fdc_id+400000000
              WHERE measurements.source='usda' AND nutrient_id IN ("""
        + ",".join(map(str, codes))
        + """)
              GROUP BY food,category,nutrient_id HAVING min(amount)=max(amount) AND min(amount)>=0 AND isfinite(max(amount)))
        GROUP BY food,category HAVING count(*)=10 ORDER BY food"""
    ).fetchall()
    out = []
    for category in sorted({r[1] for r in rows if r[1]}):
        group = [r for r in rows if r[1] == category]
        if len(group) < 8:
            continue
        x = rankdata(np.asarray([r[2] for r in group]), axis=0) / len(group)
        distance = cdist(x, x, "euclidean") / np.sqrt(len(codes))
        np.fill_diagonal(distance, np.inf)
        for i, (key, _, _) in enumerate(group):
            for j in np.argsort(distance[i], kind="stable")[:3]:
                if distance[i, j] <= 0.20:
                    out.append((key, group[j][0], category, float(distance[i, j])))
    insert(db, "nutrient_neighbors", out)
    db.execute(
        """INSERT INTO links SELECT a,b,'SIMILAR_NUTRIENTS','RMS percentile distance · smaller is closer',category,10,distance FROM nutrient_neighbors"""
    )


def build(db, root, archive, **_):
    db.execute("""
    CREATE TABLE terms AS SELECT id,label,norm(label) term,freq FROM raw.labels
       UNION ALL SELECT id,label,norm(label),freq FROM new_labels;
    CREATE TABLE canonical_text AS SELECT term,first(id ORDER BY freq DESC,id) id FROM terms GROUP BY term;
    CREATE TABLE text_map AS SELECT t.id,c.id preferred FROM terms t JOIN canonical_text c USING(term);
    CREATE TABLE package_evidence AS SELECT i.parent,i.pos,i.child,i.food,i.container,i.size,i.size_unit,i.basis,i.declared_g,i.raw,i.qty,i.unit
      FROM interpreted i WHERE i.basis IS NOT NULL;
    INSERT INTO links SELECT child,food,'PARSED_AS','measure separated',first(raw ORDER BY length(raw),raw),count(*),NULL
      FROM package_evidence WHERE child<>food GROUP BY child,food;
    CREATE TABLE conversions AS
      WITH observations AS (
        SELECT m.preferred food,i.unit,host,median(size/qty) g,count(*) n,min(i.parent) example_id
        FROM interpreted i JOIN text_map m ON m.id=i.food JOIN recipes r ON r.id=i.parent
        WHERE i.basis='alternate' AND i.unit IN ('cup','tbsp','tsp') AND size_unit='g'
          AND qty>0 AND qty=qty_max AND size>0 AND host<>'' AND size/qty BETWEEN 0.1 AND 1000
          AND NOT regexp_matches(lower(i.raw),'(or more|to taste|[0-9] *(to|–) *[0-9])')
        GROUP BY ALL)
      SELECT * FROM observations;
    CREATE TABLE learned AS SELECT food,unit,count(*) hosts,sum(n) lines,quantile_cont(g,0.1) low,
      median(g) grams,quantile_cont(g,0.9) high,min(example_id) example_id
      FROM conversions GROUP BY food,unit HAVING count(*)>=5;
    CREATE TABLE validation AS
      WITH fit AS (SELECT food,unit,median(g) predicted,count(*) n FROM conversions WHERE hash(host)%5<>0 GROUP BY ALL HAVING count(*)>=5)
      SELECT c.food,c.unit,host,c.g observed,f.predicted,abs(c.g-f.predicted)/c.g error FROM conversions c
      JOIN fit f USING(food,unit) WHERE hash(c.host)%5=0;
    CREATE TABLE evidence AS
      SELECT h.x,h.y,h.support,h.example,h.example_id,count(DISTINCT host) hosts,
        count(DISTINCT parent) FILTER (WHERE norm(split_part(l.label,'(',1))=a.term) AS forward_count,
        count(DISTINCT parent) FILTER (WHERE norm(split_part(l.label,'(',1))=b.term) AS reverse_count
      FROM raw.hints h JOIN terms a ON a.id=h.x JOIN terms b ON b.id=h.y
      JOIN (SELECT id,label,norm(split_part(label,'(',1)) lhs,norm(regexp_extract(label,'\\(([^()]+)\\)$',1)) rhs
        FROM raw.labels WHERE regexp_full_match(label,'[^()]{2,42}\\([^()]{2,42}\\)')) l
      ON least(l.lhs,l.rhs)=least(a.term,b.term) AND greatest(l.lhs,l.rhs)=greatest(a.term,b.term)
      JOIN raw.occurrences o ON o.child=l.id JOIN recipes r ON r.id=o.parent GROUP BY ALL;
    """)
    # Use sets of names only for discovering variants. Keep every occurrence for computation.
    db.execute("""
    CREATE TABLE signatures AS WITH items AS (
      SELECT parent,list_sort(list(DISTINCT preferred)) items FROM interpreted i LEFT JOIN text_map t ON t.id=i.food
      GROUP BY parent HAVING count(*)=count(food) AND count(DISTINCT preferred) BETWEEN 4 AND 25)
      SELECT parent,norm(name) title,host,items,hash(items) fingerprint FROM items JOIN recipes ON id=parent
      WHERE length(norm(name))>=5 AND host<>'';
    CREATE TABLE near_twins AS
      SELECT parent,first_value(parent) OVER (PARTITION BY title,items ORDER BY parent) exemplar
      FROM signatures QUALIFY parent<>exemplar;
    INSERT INTO links SELECT parent,exemplar,'SAME_LABEL_SET','same title and normalized ingredient set','amounts and instructions may differ',NULL,NULL FROM near_twins;
    CREATE TABLE swaps AS
      WITH families AS (SELECT title FROM signatures GROUP BY title HAVING count(DISTINCT host)>=2 AND count(*) BETWEEN 2 AND 150),
      variants AS (
        SELECT parent,host,title,items,unnest(items) excluded FROM signatures JOIN families USING(title)),
      buckets AS (
        SELECT title,excluded,parent,host,list_filter(items,lambda x: x<>excluded) others FROM variants),
      pairs AS (SELECT DISTINCT a.title,a.excluded x,b.excluded y,a.parent example_a,b.parent example_b,a.host h1,b.host h2
        FROM buckets a JOIN buckets b ON a.title=b.title AND a.others=b.others AND a.excluded<b.excluded AND a.host<>b.host)
      SELECT x,y,count(DISTINCT title) titles,count(*) pairs,
        first(example_a ORDER BY example_a,example_b) example_a,first(example_b ORDER BY example_a,example_b) example_b
        FROM pairs GROUP BY x,y HAVING count(DISTINCT title)>=2;
    INSERT INTO links SELECT x,y,'VARIANT_SWAP','same title and all other labels across hosts',
        'recipe pair '||example_a||' / '||example_b,titles,NULL FROM swaps;
    """)
    nutrients(db)
    print(db.execute("select relation,count(*) from links group by 1").fetchall())
    print(
        "Held out by host",
        db.execute(
            "select count(*),median(error),avg((error<=0.2)::int) from validation"
        ).fetchone(),
    )

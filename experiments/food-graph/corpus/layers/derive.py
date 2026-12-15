"""L4 materialized projections. Never propagate through guesses, category edges or barcode neighbors."""

import math


def breakdown(food, grams, profile, children, stack=()):
    """Expand a weighed composite to a frontier of measured foods. Children require a known batch yield."""
    if food in stack or len(stack) >= 32:
        raise ValueError("Cyclic or excessively deep composition")
    if not math.isfinite(grams) or grams <= 0:
        raise ValueError("Invalid mass")
    observed = profile(food)
    if observed is not None:
        return [(stack + (food,), grams, observed)]
    batch, parts = children(food)
    if not batch or not math.isfinite(batch) or batch <= 0 or not parts:
        raise ValueError("Missing yield or unmeasured food")
    return [
        row
        for part, g in parts
        for row in breakdown(
            part, grams * g / batch, profile, children, stack + (food,)
        )
    ]


def build(db, root, **_):
    from quality import refine

    refine(db)
    db.execute("""
    CREATE TABLE latest_decision AS SELECT * FROM ledger QUALIFY row_number() OVER(PARTITION BY parent,pos ORDER BY seq DESC)=1;
    CREATE TABLE accepted AS
      SELECT parent,pos,target,grams,'source statement' method,raw FROM statements s ANTI JOIN latest_decision l USING(parent,pos)
      UNION ALL SELECT i.parent,i.pos,d.target,i.grams,'review '||d.seq,i.raw FROM latest_decision d JOIN interpreted i USING(parent,pos)
        WHERE action='approve' AND i.grams=i.grams_max AND i.grams>0 AND i.unit IN ('g','mg','kg','oz','lb')
          AND isfinite(i.grams) AND i.basis IS NULL;
    CREATE TABLE coverage AS SELECT i.parent,count(*) n,count(a.target) resolved,sum(a.grams) known_g
        FROM interpreted i LEFT JOIN accepted a USING(parent,pos) GROUP BY i.parent;
    CREATE TABLE contributions AS
      WITH unique_values AS (
        SELECT m.food,m.nid,min(m.amount) amount FROM measurements m SEMI JOIN accepted a ON a.target=m.food
        GROUP BY m.food,m.nid HAVING min(amount)=max(amount) AND min(amount)>=0 AND isfinite(max(amount)))
      SELECT a.*,m.nid,m.amount per100,m.amount*a.grams/100 contribution
      FROM accepted a JOIN unique_values m ON a.target=m.food;
    CREATE TABLE totals AS
       WITH t AS (SELECT parent,nid,count(*) covered,sum(contribution ORDER BY pos) subtotal FROM contributions GROUP BY ALL)
       SELECT t.*,c.n,CASE WHEN covered=n THEN subtotal END batch,
         CASE WHEN covered=n AND servings=servings_max AND servings>0 THEN subtotal/servings END per_serving
       FROM t JOIN coverage c USING(parent) JOIN recipes r ON r.id=c.parent;
    CREATE TABLE score_components AS
       SELECT s.code,f.nid,s.amount,f.weight,f.reference_amount,s.amount*f.weight/f.reference_amount term
       FROM s2values s JOIN factors f ON f.code=s.factor;
    CREATE TABLE recipe_scores AS
      SELECT a.parent,c.n,count(s.rebuilt) profiles,countif(w.status='reproduced') agreements,
        CASE WHEN count(s.rebuilt)=c.n THEN sum(s.rebuilt*a.grams/100 ORDER BY a.pos) END reconstructed_batch,
        CASE WHEN countif(w.status='reproduced')=c.n THEN sum(w.fii*a.grams/100 ORDER BY a.pos) END matched_batch
      FROM accepted a JOIN coverage c USING(parent)
      LEFT JOIN (SELECT code,sum(term ORDER BY nid) rebuilt FROM score_components GROUP BY code HAVING count(DISTINCT nid)=39) s ON a.target=600000000+s.code
      LEFT JOIN wang w ON s.code=w.code GROUP BY a.parent,c.n;
    CREATE TABLE estimates AS
       WITH single_proxy AS (SELECT food,min(target) target FROM candidates WHERE origin='demo proxy' GROUP BY food HAVING count(DISTINCT target)=1)
       SELECT i.parent,i.pos,p.target,t.preferred food,
        CASE WHEN unit_mass THEN i.grams ELSE i.qty*l.grams END mass,
        CASE WHEN unit_mass THEN i.grams ELSE i.qty*l.low END low,
        CASE WHEN unit_mass THEN i.grams ELSE i.qty*l.high END high,
        CASE WHEN unit_mass THEN 'explicit mass' ELSE 'host median' END basis
       FROM (SELECT *,unit IN ('g','mg','oz','lb','kg') AND grams=grams_max AND grams>0 AND isfinite(grams) unit_mass FROM interpreted) i
       JOIN text_map t ON i.food=t.id JOIN single_proxy p ON t.preferred=p.food
       LEFT JOIN learned l ON l.food=t.preferred AND i.unit=l.unit
       ANTI JOIN accepted a USING(parent,pos) ANTI JOIN latest_decision d USING(parent,pos)
       WHERE i.basis IS NULL AND (unit_mass OR (l.grams>0 AND i.qty>0 AND i.qty=i.qty_max))
         AND NOT regexp_matches(lower(i.raw),'(optional|or more|to taste|as needed| or )');
    CREATE TABLE estimate_coverage AS
      SELECT e.parent,count(*) covered,c.n,sum(e.mass*m.kcal/100) partial_kcal,sum(e.low*m.kcal/100) low_kcal,sum(e.high*m.kcal/100) high_kcal
      FROM estimates e JOIN coverage c USING(parent) JOIN
        (SELECT food,min(amount) kcal FROM measurements WHERE source='usda' AND nid='fdc:1008' GROUP BY food HAVING min(amount)=max(amount))m
        ON m.food=e.target GROUP BY e.parent,c.n;
    CREATE TABLE listings AS SELECT id,name,kind,ref,url,freq,norm(name) term FROM raw.nodes
       UNION ALL SELECT id,name,kind,ref,url,freq,norm(name) FROM extra;
    CREATE TABLE citations AS SELECT DISTINCT i.parent,i.pos,i.raw,t.label,coalesce(i.declared_g,i.grams) g,i.basis,i.food,i.child
      FROM interpreted i LEFT JOIN terms t ON t.id=i.food WHERE i.basis IS NOT NULL;
    """)
    print(
        db.execute(
            "select count(*),countif(covered=n) from estimate_coverage"
        ).fetchone()
    )
    print(
        db.execute(
            "select count(*),count(reconstructed_batch),count(matched_batch) from recipe_scores"
        ).fetchone()
    )

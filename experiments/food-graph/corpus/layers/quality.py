"""Keep weak patterns inspectable while preventing them from becoming identity evidence."""


def refine(db):
    db.execute("""
    CREATE TABLE hint_quality AS
      SELECT e.*,CASE WHEN contains(a.label,'�') OR contains(b.label,'�') THEN 'encoding'
        WHEN regexp_full_match(a.term,'cold|hot|soft|softened|plain|mashed|cooked|unsweetened|unbleached|each|white|chopped|diced|drained|melted|optional')
          OR regexp_full_match(b.term,'cold|hot|soft|softened|plain|mashed|cooked|unsweetened|unbleached|each|white|chopped|diced|drained|melted|optional') THEN 'qualifier'
        WHEN hosts<5 OR least(forward_count,reverse_count)<5 THEN 'limited support'
        ELSE 'bidirectional candidate' END verdict
      FROM evidence e JOIN terms a ON a.id=e.x JOIN terms b ON b.id=e.y;
    UPDATE links l SET relation='PARENTHETICAL',method=q.verdict FROM hint_quality q
      WHERE l.relation='POSSIBLE_ALIAS' AND l.a=q.x AND l.b=q.y AND q.verdict<>'bidirectional candidate';
    CREATE TABLE basis_alerts AS
      SELECT c.*,p.serving,us_kcal*p.serving/100 expected_serving,p.package
      FROM label_comparison c JOIN products p ON p.id=c.a JOIN products o ON o.id=c.b
      WHERE p.serving=o.serving AND p.serving BETWEEN 1 AND 90
       AND abs(off_kcal-us_kcal*p.serving/100)<=1 AND abs(off_kcal-us_kcal)>=50
       AND length(trim(p.package))>0 AND lower(trim(p.package))=lower(trim(o.package));
    INSERT INTO links SELECT a,b,'CHECK_SERVING_BASIS','same GTIN, package text and serving number',
        us_kcal||' kcal/100 g × '||serving||' g / 100 = '||round(expected_serving,2)||' kcal vs OFF per-100 field '||round(off_kcal,2),
        NULL,abs(off_kcal-expected_serving) FROM basis_alerts;
    CREATE TABLE flags AS
      SELECT food,nid,amount,source,'negative or nonfinite' issue FROM measurements WHERE amount<0 OR NOT isfinite(amount)
      UNION ALL SELECT id,'off:'||metric,per100,'off','negative or nonfinite' FROM off_values WHERE per100<0 OR NOT isfinite(per100);
    CREATE TABLE heldout AS SELECT food,unit,count(*) hosts,median(error) relative_error,avg((error<=.20)::INTEGER) within20
       FROM validation GROUP BY ALL;
    """)
    print(
        db.execute(
            "SELECT verdict,count(*) FROM hint_quality GROUP BY verdict"
        ).fetchall()
    )
    print(db.execute("SELECT count(*) FROM basis_alerts").fetchone())

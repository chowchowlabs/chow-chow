CREATE TABLE recipes AS
SELECT r.id,r.kind, count(*) n, count(first_pass) matched, count(target) unique_match,
 count(mass_g) weighed, countif(six) six_count,
 CASE WHEN count(first_pass)=n THEN max(first_pass) END label_pass,
 CASE WHEN count(mass_pass)=n THEN max(mass_pass) END mass_pass
FROM lines l JOIN src.recipes r ON r.id=l.parent GROUP BY r.id,r.kind;

CREATE TABLE coverage AS
WITH l AS (
 SELECT coalesce(r.kind,'ALL') cohort,count(*) total,
 countif(first_pass=0) z,countif(first_pass<=1) a,countif(first_pass<=2) b,countif(first_pass<=3) c,countif(first_pass<=4) d,countif(first_pass<=5) d5,count(first_pass) d6,
 count(target) e,countif(mass_pass<=7) f,countif(mass_pass<=8) g,count(mass_pass) h,countif(six) i
 FROM lines JOIN (SELECT id,kind FROM recipes) r ON parent=r.id GROUP BY GROUPING SETS ((r.kind),())),
 r AS (
 SELECT coalesce(kind,'ALL') cohort,count(*) total,
 countif(label_pass=0) z,countif(label_pass<=1) a,countif(label_pass<=2) b,countif(label_pass<=3) c,countif(label_pass<=4) d,countif(label_pass<=5) d5,count(label_pass) d6,
 countif(unique_match=n) e,countif(mass_pass<=7) f,countif(mass_pass<=8) g,count(mass_pass) h,countif(six_count=n) i
 FROM recipes GROUP BY GROUPING SETS ((kind),()))
SELECT l.cohort,unnest(range(1,13)) stage,l.total line_total,r.total recipe_total,
 unnest([l.z,l.a,l.b,l.c,l.d,l.d5,l.d6,l.e,l.f,l.g,l.h,l.i]) line_count,
 unnest([r.z,r.a,r.b,r.c,r.d,r.d5,r.d6,r.e,r.f,r.g,r.h,r.i]) recipe_count
FROM l JOIN r USING(cohort);

-- Repeated ingredients may be legitimate. Flag for review instead of guessing.
CREATE TABLE batch_flags AS
SELECT l.parent, count(DISTINCT lower(trim(i.raw)))<count(*) repeated_line,
 max(l.mass_g)>10000 large_amount
FROM lines l JOIN src.interpreted i USING(parent,pos)
SEMI JOIN recipes ON l.parent=id AND six_count=n
GROUP BY l.parent HAVING repeated_line OR large_amount;

-- Only full six-field batches. No missing-as-zero arithmetic or cooked yield guesses.
CREATE TABLE experimental_batches AS
SELECT parent,sum(mass_g*kcal/100 ORDER BY pos) kcal,
 sum(mass_g*protein/100 ORDER BY pos) protein,sum(mass_g*fat/100 ORDER BY pos) fat,
 sum(mass_g*carbs/100 ORDER BY pos) carbs,sum(mass_g*fiber/100 ORDER BY pos) fiber,
 sum(mass_g*sodium/100 ORDER BY pos) sodium
FROM lines JOIN profiles ON target=food SEMI JOIN recipes ON parent=id AND six_count=n
ANTI JOIN batch_flags USING(parent) GROUP BY parent;
CREATE TABLE review_queue AS
SELECT label_id, count(*) occurrences, count(DISTINCT parent) recipes,
 CASE WHEN first_pass IS NULL THEN 'unmatched' WHEN first_pass>=5 THEN 'search only' WHEN target IS NULL THEN 'ambiguous'
      WHEN mass_pass IS NULL THEN 'amount or wording' ELSE 'missing nutrient' END reason
FROM lines WHERE NOT six GROUP BY label_id,reason;

-- Lexical compression is distinct from finding a nutrient candidate.
CREATE TABLE reduction AS
WITH used AS (
 SELECT food,count(*) n FROM src.interpreted WHERE food IS NOT NULL GROUP BY food)
SELECT sum(n) assigned_lines, count(DISTINCT label) labels,
 count(DISTINCT nullif(token,'')) normalized,
 count(DISTINCT nullif(reduced,'')) simplified
FROM used JOIN labels ON id=food;

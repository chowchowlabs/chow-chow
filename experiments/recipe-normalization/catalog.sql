-- Snapshot-specific row IDs are retained. Never collapse US and Canadian profiles.
CREATE MACRO norm(s) AS trim(regexp_replace(lower(nfc_normalize(replace(s, '’', ''''))),
    '[[:space:],.;:*‐‑–—-]+', ' ', 'g'));
CREATE MACRO cleaned(s) AS trim(regexp_replace(regexp_replace(
    regexp_replace(s, ' *\( *\) *$', ''),
    '^((de la|de|di|of|el|tl|tsp|tbsp|prise|pinch of|cloves of|clove of|finely|roughly|chopped|minced|sliced|diced|crushed|large|small|medium|melted|softened|cold|warm|boiling) )+', ''),
    ' (to taste|по вкусу|q b|finely chopped|chopped|minced|sliced|diced|melted|softened|peeled)$', ''));
CREATE TABLE reference AS
SELECT id,kind,ref,name FROM src.listings
WHERE kind IN ('fdc','survey','CNF','USDA 2017–18','input');

CREATE TEMP TABLE metric_codes AS
WITH mapping(metric,us,other,u) AS (VALUES
 ('kcal','1008','208','kcal'), ('protein','1003','203','g'), ('fat','1004','204','g'),
 ('carbs','1005','205','g'), ('fiber','1079','291','g'), ('sodium','1093','307','mg'))
SELECT metric,'fdc:'||us nid,u,1 priority FROM mapping
UNION ALL SELECT metric,'survey:'||other,u,1 FROM mapping
UNION ALL SELECT metric,'cnf:'||other,u,1 FROM mapping
UNION ALL VALUES ('kcal','fdc:2048','kcal',2), ('kcal','fdc:2047','kcal',3);

-- Conflicts in the preferred field are not grounds for falling back to another field.
CREATE TABLE nutrients AS
WITH checked AS (
 SELECT food,metric,nid,priority,u,
    CASE WHEN count(*)=count(amount) AND min(amount)=max(amount)
         AND min(amount)>=0 AND isfinite(max(amount)) THEN min(amount) END per100
 FROM src.measurements JOIN metric_codes USING(nid) SEMI JOIN reference ON food=id
 GROUP BY ALL)
SELECT food,metric,nid,u,per100 FROM checked
QUALIFY row_number() OVER (PARTITION BY food,metric ORDER BY priority)=1;
CREATE TABLE profiles AS
SELECT food, max(per100) FILTER(metric='kcal') kcal, max(per100) FILTER(metric='protein') protein,
 max(per100) FILTER(metric='carbs') carbs, max(per100) FILTER(metric='fat') fat,
 max(per100) FILTER(metric='fiber') fiber, max(per100) FILTER(metric='sodium') sodium,
 count(per100)=6 complete
FROM nutrients GROUP BY food;

CREATE TABLE vocabulary AS
SELECT lower(trim(name)) term, id target, 'name' method FROM reference WHERE kind IN ('fdc','survey','CNF')
UNION ALL
SELECT norm(name),id,'normalized' FROM reference WHERE kind IN ('fdc','survey','CNF')
UNION ALL
SELECT norm(term),food,'source_alias' FROM src.aliases SEMI JOIN reference ON food=id
 WHERE source IN ('glossary','cnf')
UNION ALL
SELECT norm(unnest(string_split(aliases,'|'))),400000000+fdc_id,'seed' FROM seeds;
CREATE TEMP TABLE direct AS
SELECT term,list(DISTINCT target ORDER BY target) choices FROM vocabulary
 WHERE method='name' AND length(term)>1 GROUP BY term;
CREATE TEMP TABLE lookup AS
SELECT term,list(DISTINCT target ORDER BY target) choices,
 min(CASE method WHEN 'normalized' THEN 2 WHEN 'source_alias' THEN 2 ELSE 3 END) pass
FROM vocabulary WHERE method<>'name' AND length(term)>1 GROUP BY term;

-- Look up distinct labels once, then join back by occurrence. Never discard alternatives.
CREATE TABLE labels AS
WITH keys AS (SELECT id,label,norm(label) token FROM src.terms),
 forms AS (SELECT *,cleaned(token) reduced FROM keys)
SELECT f.*, CASE WHEN d.choices IS NOT NULL THEN 1 WHEN n.choices IS NOT NULL THEN n.pass
                 WHEN r.choices IS NOT NULL THEN 4 END first_pass,
 coalesce(n.choices,d.choices,r.choices) choices
FROM forms f LEFT JOIN direct d ON lower(trim(f.label))=d.term
LEFT JOIN lookup n ON f.token=n.term
LEFT JOIN lookup r ON f.reduced=r.term AND f.reduced<>f.token;

-- Only unqualified, unambiguous source measures. A sliced cup is not a mashed cup.
CREATE TABLE measures AS
WITH pieces AS (
 SELECT food,regexp_extract(lower(trim(description)), '([a-z]+)$',1) unit,
 grams / try_cast(split_part(trim(description),' ',1) AS DOUBLE) g
 FROM src.portions SEMI JOIN reference ON food=id
 WHERE regexp_full_match(lower(trim(description)), '[0-9]+(\.[0-9]+)? +(cup|tbsp|tsp|clove|small|medium|large)'))
SELECT food,unit,min(g) grams FROM pieces GROUP BY ALL
HAVING min(g)=max(g) AND min(g)>0 AND isfinite(max(g));

-- Search-only expansion. Bound broad families, keep every alternative and
-- restrict multilingual traversal to one concept. Never authorize a calculation.
CREATE TABLE suggestions AS
WITH families AS (
 SELECT norm(split_part(name,',',1)) term,id target FROM reference
 WHERE kind IN ('fdc','CNF','survey') AND contains(name,',')
 UNION ALL
 SELECT norm(split_part(name,',',2)||' '||split_part(name,',',1)),id FROM reference
 WHERE kind='fdc' AND split_part(name,',',1) IN ('Oil','Cheese','Vinegar','Sauce')
 UNION ALL
 SELECT norm(split_part(name,',',2)),id FROM reference
 WHERE kind='fdc' AND starts_with(name,'Spices,')),
 anchors AS (
 SELECT DISTINCT a.food, a.source, v.target FROM src.aliases a JOIN vocabulary v
 ON norm(a.term)=v.term AND a.language='en'
 WHERE a.source IN ('openfoodfacts','wikidata','foodon') AND length(v.term)>=3),
 proposals AS (
 SELECT term,target,5 pass,NULL::BIGINT via FROM families WHERE length(term)>=3
 UNION ALL
 SELECT norm(a.term),target,6,food FROM anchors JOIN src.aliases a USING(food,source)
 WHERE length(norm(a.term))>=3)
SELECT DISTINCT term,target,pass,via FROM proposals
QUALIFY count(DISTINCT target) OVER (PARTITION BY term) BETWEEN 1 AND 32;

CREATE TEMP TABLE expansion AS
SELECT term,min(pass) pass,list(DISTINCT target ORDER BY target) choices
FROM suggestions GROUP BY term;
CREATE TEMP TABLE extra_matches AS
SELECT l.id,min(e.pass) first_pass, list(DISTINCT candidate ORDER BY candidate) choices
FROM (SELECT id,unnest([token,reduced]) k FROM labels WHERE first_pass IS NULL) l
JOIN expansion e ON l.k=e.term, unnest(e.choices) t(candidate)
GROUP BY l.id;
UPDATE labels SET first_pass=x.first_pass,choices=x.choices FROM extra_matches x WHERE labels.id=x.id;

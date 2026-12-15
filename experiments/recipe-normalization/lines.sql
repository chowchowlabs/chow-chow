-- Recheck original wording. Reject alternatives, unsupported units, ranges,
-- dropped modifiers, package counts and unresolved quantities for the mass pass.
CREATE TEMP TABLE hits AS
SELECT i.parent,i.pos,i.food label_id,l.first_pass,len(l.choices) options,
 CASE WHEN l.first_pass<=4 AND len(l.choices)=1 THEN l.choices[1] END target,
 l.token,l.reduced,lower(trim(i.raw)) wording,i.qty,i.qty_max,i.unit,i.grams,i.grams_max,
 i.size,i.size_unit,i.basis,m.preferred
FROM src.interpreted i JOIN labels l ON l.id=i.food AND l.first_pass IS NOT NULL
LEFT JOIN src.text_map m ON i.food=m.id
ANTI JOIN src.latest_decision v USING(parent,pos)
ANTI JOIN src.accepted a USING(parent,pos);

CREATE MACRO without_number(s) AS regexp_replace(s,
 '^([0-9]+ +[0-9]+/[0-9]+|[0-9]+/[0-9]+|[0-9]*[¼½¾⅓⅔⅛⅜⅝⅞]|[0-9]+([.][0-9]+)?|[.][0-9]+) *','');
-- Verify the original quantity separately from the imported parser.
CREATE MACRO amount_text(v) AS CASE
 WHEN contains(v,'/') THEN
  coalesce(try_cast(regexp_extract(v,'^([0-9]+) +',1) AS DOUBLE),0)
  +try_cast(regexp_extract(v,'([0-9]+)/',1) AS DOUBLE)/nullif(try_cast(split_part(v,'/',2) AS DOUBLE),0)
 WHEN regexp_matches(v,'[¼½¾⅓⅔⅛⅜⅝⅞]$') THEN
  coalesce(try_cast(regexp_extract(v,'^[0-9]+') AS DOUBLE),0)
  +CASE right(v,1) WHEN '¼' THEN 0.25 WHEN '½' THEN 0.5 WHEN '¾' THEN 0.75
    WHEN '⅓' THEN 1.0/3 WHEN '⅔' THEN 2.0/3 WHEN '⅛' THEN 0.125
    WHEN '⅜' THEN 0.375 WHEN '⅝' THEN 0.625 WHEN '⅞' THEN 0.875 END
 ELSE try_cast(v AS DOUBLE) END;
CREATE MACRO strip_unit(s) AS regexp_replace(s,
 '^(kilograms?|kg|milligrams?|mg|grams?|gr|g|ounces?|oz|pounds?|lbs?|cups?|tablespoons?|tbsp|teaspoons?|tsp|cloves?)([.]? +|$)','');
CREATE MACRO raw_unit(s) AS CASE
 WHEN regexp_matches(s,'^kilogram|^kg') THEN 'kg'
 WHEN regexp_matches(s,'^milligram|^mg') THEN 'mg'
 WHEN starts_with(s,'g') THEN 'g'
 WHEN regexp_matches(s,'^ounce|^oz') THEN 'oz'
 WHEN regexp_matches(s,'^pound|^lb') THEN 'lb'
 WHEN starts_with(s,'cup') THEN 'cup'
 WHEN regexp_matches(s,'^tablespoon|^tbsp') THEN 'tbsp'
 WHEN regexp_matches(s,'^teaspoon|^tsp') THEN 'tsp'
 WHEN starts_with(s,'clove') THEN 'clove' END;
CREATE MACRO mass_factor(u) AS CASE u WHEN 'g' THEN 1.0 WHEN 'kg' THEN 1000.0
 WHEN 'mg' THEN 0.001 WHEN 'lb' THEN 453.59237 WHEN 'oz' THEN 28.349523125 END;
CREATE TEMP TABLE mass AS
WITH simple AS (
 SELECT *, without_number(wording) rest,
 CASE WHEN unit IS NULL AND regexp_matches(token,'^(large|medium|small) eggs?$')
      THEN split_part(token,' ',1) ELSE unit END measure_unit
 FROM hits WHERE target IS NOT NULL AND qty>0 AND qty=qty_max AND isfinite(qty)
 AND (basis IS NULL OR (basis='alternate' AND size_unit='g' AND size>0 AND isfinite(size)))
 AND NOT regexp_matches(wording,'(optional|to taste|as needed|plus |[0-9] *[-–—] *[0-9]|[0-9] +to +[0-9]|по вкусу|\bor\b)')),
 checked AS (
 SELECT *, CASE WHEN basis='alternate' THEN regexp_replace(strip_unit(rest),
                  '^\([0-9]+([.][0-9]+)? *g(rams?)?\) *','')
                ELSE strip_unit(rest) END remainder
 FROM simple WHERE rest<>wording
 AND abs(qty-amount_text(trim(left(wording,length(wording)-length(rest)))))<0.00001
 AND ((rest<>strip_unit(rest) AND raw_unit(rest)=unit) OR (unit IS NULL AND measure_unit IN ('large','medium','small')))),
 consistent AS (
 SELECT * FROM checked WHERE cleaned(norm(remainder))=reduced AND
   (basis IS NULL OR regexp_matches(strip_unit(rest),'^\([0-9]+([.][0-9]+)? *g(rams?)?\) *'))),
 measured AS (
 SELECT c.parent,c.pos,c.qty,
 CASE WHEN c.basis='alternate' AND c.size=try_cast(regexp_extract(strip_unit(c.rest),
        '^\(([0-9]+[.]?[0-9]*)',1) AS DOUBLE) THEN c.size
      WHEN c.unit IN ('mg','g','kg','oz','lb') AND c.grams=c.grams_max
       AND abs(c.grams-c.qty*mass_factor(c.unit))<0.0001 THEN c.grams END explicit_g,
 CASE WHEN c.basis IS NULL AND (c.unit IS NULL OR c.unit='clove' OR NOT
       regexp_matches(c.wording,'(diced|minced|sliced|chopped|packed|crushed|melted|softened)'))
       THEN p.grams*c.qty END reference_g,
 CASE WHEN c.basis IS NULL AND c.unit IN ('cup','tbsp','tsp') AND a.hosts>=10 AND a.low>0 AND a.high<=2*a.low
        AND NOT regexp_matches(c.wording,'(diced|minced|sliced|chopped|packed|crushed|melted|softened)')
        AND a.low<=a.grams AND a.grams<=a.high THEN a.grams*c.qty END learned_g,
 a.low*c.qty low_g,a.high*c.qty high_g,a.hosts
 FROM consistent c LEFT JOIN measures p ON p.food=c.target AND p.unit=c.measure_unit
 LEFT JOIN src.learned a ON a.food=c.preferred AND a.unit=c.unit)
SELECT parent,pos,coalesce(explicit_g,reference_g,learned_g) mass_g,
 CASE WHEN explicit_g IS NOT NULL THEN 7 WHEN reference_g IS NOT NULL THEN 8 ELSE 9 END mass_pass,
 CASE WHEN explicit_g IS NULL AND reference_g IS NULL THEN low_g END low_g,
 CASE WHEN explicit_g IS NULL AND reference_g IS NULL THEN high_g END high_g,
 CASE WHEN explicit_g IS NULL AND reference_g IS NULL THEN hosts END hosts
FROM measured WHERE mass_g>0 AND isfinite(mass_g);

CREATE TABLE lines AS
SELECT i.parent,i.pos,i.food label_id,
 CASE WHEN a.target IS NOT NULL THEN 0 ELSE h.first_pass END first_pass,
 CASE WHEN a.target IS NOT NULL THEN 1 ELSE h.options END options,
 coalesce(a.target,h.target) target,
 CASE WHEN a.target IS NOT NULL THEN 7 ELSE m.mass_pass END mass_pass,
 coalesce(a.grams,m.mass_g) mass_g,m.low_g,m.high_g,m.hosts,
 coalesce(a.grams,m.mass_g) IS NOT NULL AND coalesce(p.complete,false) six
FROM src.interpreted i LEFT JOIN hits h USING(parent,pos)
LEFT JOIN mass m USING(parent,pos) LEFT JOIN src.accepted a USING(parent,pos)
LEFT JOIN profiles p ON p.food=coalesce(a.target,h.target);
DROP TABLE mass;
DROP TABLE hits;

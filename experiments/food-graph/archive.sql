-- The input is the bundled reference release. Each occurrence has its own
-- ordinal, so two uses of one food never overwrite one another.
CREATE TEMP TABLE seed AS
SELECT convert_from(decode(:'release_b64','base64'),'UTF8')::jsonb AS doc;
CREATE TABLE release AS SELECT doc - 'recipes' - 'foods' AS metadata FROM seed;
CREATE TABLE food (name text PRIMARY KEY, profile jsonb NOT NULL);
INSERT INTO food SELECT key, value FROM seed, jsonb_each(doc->'foods');
CREATE TABLE recipe (
    id text PRIMARY KEY, ordinal integer UNIQUE NOT NULL,
    original boolean NOT NULL, properties jsonb NOT NULL
);
INSERT INTO recipe
SELECT item->>'id', n, n <= (doc->>'initialCount')::integer, item - 'inputs'
FROM seed, jsonb_array_elements(doc->'recipes') WITH ORDINALITY AS r(item,n);
CREATE TABLE ingredient (
    recipe_id text REFERENCES recipe, position integer, food_name text NOT NULL REFERENCES food,
    amount numeric CHECK (amount > 0), unit text NOT NULL,
    PRIMARY KEY (recipe_id, position)
);
INSERT INTO ingredient
SELECT item->>'id', n, part->>0, (part->>1)::numeric, part->>2
FROM seed, jsonb_array_elements(doc->'recipes') AS r(item),
     jsonb_array_elements(item->'inputs') WITH ORDINALITY AS i(part,n);
CREATE INDEX ingredient_by_food ON ingredient(food_name);
CREATE TABLE addition (
    sequence bigint GENERATED ALWAYS AS IDENTITY, recipe_id text PRIMARY KEY REFERENCES recipe
);
CREATE VIEW active_edges AS
SELECT i.* FROM ingredient i JOIN recipe r ON r.id = i.recipe_id
LEFT JOIN addition a ON a.recipe_id = r.id
WHERE r.original OR a.recipe_id IS NOT NULL;
CREATE VIEW archive AS
WITH records AS (
    SELECT r.ordinal, r.properties || jsonb_build_object('inputs',
        jsonb_agg(jsonb_build_array(i.food_name, i.amount, i.unit) ORDER BY i.position)
    ) AS record
    FROM recipe r JOIN ingredient i ON r.id = i.recipe_id GROUP BY r.id
)
SELECT metadata || jsonb_build_object(
    'recipes', (SELECT jsonb_agg(record ORDER BY ordinal) FROM records),
    'foods', (SELECT jsonb_object_agg(name, profile) FROM food),
    'added', COALESCE((SELECT jsonb_agg(recipe_id ORDER BY sequence) FROM addition), '[]'),
    'archiveLinks', (SELECT count(DISTINCT (recipe_id,food_name)) FROM active_edges),
    'backend', 'PostgreSQL 17'
) AS snapshot FROM release;

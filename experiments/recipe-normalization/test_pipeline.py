"""End-to-end fixtures. No recipe archive, model, credentials or network."""

import tempfile
import unittest
from pathlib import Path

import duckdb

from run import build, report

VOCAB = [(1, "banana|banane|fruit"), (2, "fruit|flour")]
FIXTURE = """
CREATE TABLE listings AS SELECT * FROM (VALUES
 (400000001,'fdc','1','Bananas, raw'),(400000002,'fdc','2','Flour, wheat'),
 (700000001,'CNF','1','Maple syrup'),(200000001,'survey','1','Soup, clear')) t(id,kind,ref,name);
CREATE TABLE aliases AS SELECT * FROM (VALUES
 (700000001,'fr','sirop','cnf'),(800000001,'en','banana','wikidata'),
 (800000001,'de','Bananen','wikidata')) t(food,language,term,source);
CREATE TABLE terms AS SELECT * FROM (VALUES (1,'banana'),(2,'flour'),(3,'fruit'),
 (4,'maple syrup'),(5,'sirop'),(6,'finely chopped banana'),(7,'soup'),
 (8,'bananen'),(9,'unknown'),(10,'banane')) t(id,label);
CREATE TABLE text_map AS SELECT id,id preferred FROM terms;
CREATE TABLE learned AS SELECT 2 food,'cup' AS unit,10 hosts,100.0 low,120.0 grams,140.0 high;
CREATE TABLE portions AS SELECT * FROM (VALUES
 (400000001,'1.0  tsp',5.0),(400000001,'1 cup',85.0),(400000001,'1 cup',90.0),
 (400000002,'1 cup, sifted',10.0)) t(food,description,grams);
CREATE TABLE dictionary AS
 SELECT 'fdc:'||f nid,u AS unit FROM (VALUES ('1008','kcal'),('1003','g'),('1004','g'),
 ('1005','g'),('1079','g'),('1093','mg'),('2047','kcal'),('2048','kcal')) t(f,u)
 UNION ALL SELECT prefix||code,u FROM (VALUES ('cnf:'),('survey:')) p(prefix)
 CROSS JOIN (VALUES ('208','kcal'),('203','g'),('204','g'),('205','g'),('291','g'),('307','mg')) t(code,u);
CREATE TABLE measurements AS SELECT id food,nid,CASE WHEN unit='kcal' THEN 100.0 ELSE 0.0 END amount
 FROM listings CROSS JOIN dictionary WHERE starts_with(nid,lower(kind)||':');
INSERT INTO measurements VALUES (400000002,'fdc:1093',22.0);
CREATE TABLE interpreted AS
 SELECT parent, pos, food, raw, qty, qty qty_max, unit, grams, grams grams_max,
 NULL::DOUBLE AS size, NULL::VARCHAR size_unit, NULL::VARCHAR basis FROM (VALUES
 (1,1,1,'10 g banana',10,'g',10),(1,2,4,'5 g maple syrup',5,'g',5),
 (2,1,2,'2 cups flour',2,'cup',NULL),(3,1,3,'1 g fruit',1,'g',1),
 (4,1,1,'2 tsp banana',2,'tsp',NULL),(4,2,9,'1 block unknown',1,NULL,NULL),
 (5,1,5,'10 g sirop',10,'g',10),(6,1,6,'2 g finely chopped banana',2,'g',2),
 (7,1,7,'10 g soup',10,'g',10),(8,1,8,'2 g Bananen',2,'g',2),
 (9,1,1,'1 cup banana',1,'cup',NULL),(10,1,1,'2 g banana, optional',2,'g',2),
 (11,1,1,'2 g banana, cooked',2,'g',2),(12,1,1,'2-3 tsp banana',2,'tsp',NULL),
 (13,1,1,'1 can banana',1,'g',1),(14,1,1,'1 cup banana',1,'tsp',NULL),
 (15,1,1,'1 g banana',1,'g',1),(16,1,1,'1 g banana',1,'g',1),
 (17,1,10,'1 g banane',1,'g',1),(18,1,1,'2 g banana',2,'g',3),
 (19,1,1,'1 cup (77g) banana',1,'cup',NULL),
 (20,1,1,'1 cup (22g) banana',1,'cup',NULL)) t(parent,pos,food,raw,qty,unit,grams);
UPDATE interpreted SET size=77,size_unit='g',basis='alternate' WHERE parent IN (19,20);
CREATE TABLE recipes AS SELECT DISTINCT parent id,'web' kind FROM interpreted;
CREATE TABLE accepted AS SELECT 15 parent,1 pos,700000001 target,1.0 grams,'1 g banana' raw;
CREATE TABLE latest_decision AS SELECT 16 parent,1 pos,'reject' AS action;
CREATE TABLE datasets AS SELECT 'example' src,'test' sha256;
"""


class Pipeline(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "fixture.duckdb"
        with duckdb.connect(str(self.path)) as db:
            db.execute(FIXTURE)
        self.db = duckdb.connect(config={"threads": 2})
        self.addCleanup(self.db.close)

    def query(self, sql):
        return self.db.execute(sql).fetchall()

    def test_candidates_do_not_promote_relationships(self):
        build(self.db, self.path, VOCAB)
        self.assertEqual(
            self.query(
                "SELECT first_pass FROM lines WHERE parent IN (1,5,6,7,8,17) AND (parent<>1 OR pos=2) ORDER BY parent"
            ),
            [(1,), (2,), (4,), (5,), (6,), (3,)],
        )
        self.assertEqual(
            self.query("SELECT parent FROM lines WHERE target IS NULL ORDER BY 1"),
            [(3,), (4,), (7,), (8,), (16,)],
        )
        self.assertEqual(
            self.query("SELECT first_pass,target FROM lines WHERE parent=15"),
            [(0, 700000001)],
        )

    def test_amounts_and_missing_values(self):
        build(self.db, self.path, VOCAB)
        self.assertEqual(
            self.query("SELECT mass_g,low_g,high_g,six FROM lines WHERE parent=2"),
            [(240, 200, 280, False)],
        )
        self.assertEqual(
            self.query("SELECT mass_g FROM lines WHERE parent=4 AND pos=1"), [(10,)]
        )
        self.assertEqual(
            self.query(
                "SELECT parent FROM lines WHERE mass_g IS NOT NULL AND (parent BETWEEN 9 AND 14 OR parent IN (18,20))"
            ),
            [],
        )
        self.assertEqual(
            self.query("SELECT mass_g FROM lines WHERE parent=19"), [(77,)]
        )
        self.assertEqual(
            self.query("SELECT sodium FROM profiles WHERE food=400000002"), [(None,)]
        )
        self.assertEqual(
            self.query("SELECT kcal,sodium FROM experimental_batches WHERE parent=1"),
            [(15, 0)],
        )
        self.assertEqual(
            self.query(
                "SELECT parent FROM experimental_batches WHERE parent IN (2,4,7,8)"
            ),
            [],
        )
        self.assertIn("22 lines in 20 recipes", report(self.db))
        self.assertEqual(
            self.query(
                "SELECT line_count,recipe_count FROM coverage WHERE cohort='web' AND stage=12"
            ),
            [(8, 6)],
        )

    def test_reject_wrong_units(self):
        with duckdb.connect(str(self.path)) as db:
            db.execute("UPDATE dictionary SET unit='g' WHERE nid='cnf:307'")
        with self.assertRaisesRegex(ValueError, "inconsistent nutrient units"):
            build(self.db, self.path, VOCAB)

    def test_reject_duplicate_positions(self):
        with duckdb.connect(str(self.path)) as db:
            db.execute(
                "INSERT INTO interpreted SELECT * FROM interpreted WHERE parent=9"
            )
        with self.assertRaisesRegex(ValueError, "Non-unique"):
            build(self.db, self.path, VOCAB)

    def test_batch_flags_and_quantity_conflicts(self):
        with duckdb.connect(str(self.path)) as db:
            db.execute("""
              INSERT INTO interpreted SELECT 1,3,food,raw,qty,qty_max,unit,grams,grams_max,size,size_unit,basis
              FROM interpreted WHERE parent=1 AND pos=1;
              UPDATE interpreted SET raw='20000 g sirop',qty=20000,qty_max=20000,grams=20000,grams_max=20000 WHERE parent=5;
              UPDATE interpreted SET raw='3 g banane' WHERE parent=17;
            """)
        build(self.db, self.path, VOCAB)
        self.assertEqual(
            self.query("SELECT * FROM batch_flags ORDER BY parent"),
            [(1, True, False), (5, False, True)],
        )
        self.assertEqual(
            self.query(
                "SELECT parent FROM experimental_batches WHERE parent IN (1,5,17)"
            ),
            [],
        )

    def test_spoon_fractions_and_weights(self):
        with duckdb.connect(str(self.path)) as db:
            db.execute("ALTER TABLE interpreted ALTER qty TYPE DOUBLE")
            db.execute("ALTER TABLE interpreted ALTER qty_max TYPE DOUBLE")
            db.execute(
                "UPDATE interpreted SET raw='½ tsp banana',qty=0.5,qty_max=0.5 WHERE parent=4 AND pos=1"
            )
        build(self.db, self.path, VOCAB)
        self.assertEqual(
            self.query("SELECT mass_g FROM lines WHERE parent=4 AND pos=1"), [(2.5,)]
        )
        self.assertEqual(
            self.query(
                "SELECT amount_text('1 1/2'),amount_text('1/4'),amount_text('1½')"
            ),
            [(1.5, 0.25, 1.5)],
        )

    def test_stale_approval(self):
        with duckdb.connect(str(self.path)) as db:
            db.execute("UPDATE accepted SET raw='stale'")
        with self.assertRaisesRegex(ValueError, "Invalid source"):
            build(self.db, self.path, VOCAB)


if __name__ == "__main__":
    unittest.main()

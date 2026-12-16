# Food evidence lab

The [L5 test-user journal](meal.md) uses this read-only graph in a separate local process. It can ask for missing ingredients, estimate weights and recall confirmed portions.

[Ask the local graph](http://127.0.0.1:18796/) or [open the haldi neighborhood](http://127.0.0.1:18797/?layer=4&food=101879700&mode=both). These links require the two local viewers below. The older archive and ten-recipe lab can stay open. Everything here is experimental. No production connection, journal, patient data or external inference service is needed.

## What “on top” means

A graph contains facts with different levels of support. A computation reads paths, counts or compares the evidence, and writes a new relationship. Its type controls where a later query may use it. The original paths are still there. L0–L4 are local vocabulary for those operations. They all live in one Ladybug property graph, with DuckDB for column scans, source rows, audit tables and the search index. A Food can contain foods and be part of other foods. A measured profile can stop a calculation at any depth.

| Layer | Example | What the program may do |
|---|---|---|
| L0, observed | A recipe CONTAINS an ingredient line with the original words, amount and position | Quote the original record |
| L1, interpreted | INTERPRETED_AS links the same position to the cleaned food and retains the package size | Display a can’s declared mass separately from edible weight |
| L2, inferred | POSSIBLE_ALIAS, CONTEXT, VARIANT_SWAP, SIMILAR_NUTRIENTS or LEARNED_MASS | Search, compare and show the evidence |
| L3, resolved | RESOLVED_TO identifies a specific recipe line with a supplied food code or an explicit review | Use the line’s mass and the selected measurement source |
| L4, calculated | BATCH_NUTRIENT, CONTRIBUTES and RECONSTRUCTED_FII | Show complete input totals and their limitations |

The native buttons choose the starting relationships. Both includes classifications, accepted matches and derived results. Expanding a node in Ladybug can traverse any type. Older ALIAS_HINT edges from the archive are unfiltered observations. The new presets use the screened pairs.

Try this in Ladybug to compare a name hypothesis to a recipe that gave rise to it. Each returned object is clickable.

```cypher
MATCH (a:Food)-[hint:POSSIBLE_ALIAS]-(b:Food)
WHERE a.id = 101879700
MATCH (dish:Food)-[line:CONTAINS]->(wording:Food)
WHERE dish.id = 7047406 AND line.pos = 6
RETURN a,hint,b,dish,line,wording;
```

To inspect how a single ingredient influences a calculation, follow the resolved line to its measured profile. Keep only the serving size or batch mass appropriate to the question.

```cypher
MATCH (dish:Food)-[line:RESOLVED_TO]->(ingredient:Food)-[m:HAS_NUTRIENT]->(nutrient:Nutrient)
WHERE dish.id = 22000004 AND nutrient.id = 'fdc:1003'
RETURN dish,line,ingredient,m,nutrient;
```

## Build locally

Use Python 3.12 and a fresh folder on a disk with room for the source files, two databases and temporary copies. Run from the food-graph experiment. The [base archive instructions](../README.md) produce the input for ARCHIVE. Its original work database, source manifest, USDA snapshot, line files and Ladybug file must come from the same build.

```sh
uv pip install -r corpus/layers/requirements.txt
export ARCHIVE=/path/to/full RELEASE=/path/to/releases/90f1e9aebb56fecb
export SOURCES=/path/to/sources ALIASES=/path/to/alias-sources-global
export KNOWLEDGE=/path/to/new-graph
sh corpus/layers/build.sh "$KNOWLEDGE"
FOOD_GRAPH_DIR="$KNOWLEDGE" FOOD_GRAPH_VIEW=knowledge sh corpus/native/run.sh
python corpus/layers/view.py "$KNOWLEDGE"
```

The static viewer and search work without a model. For Ask, run Ollama locally with qwen3:4b. The planner chooses an operation, searches the bounded result set, selects a record and can retry or inspect a linked source. Code formats claims directly from returned rows. Only the explicit question and a limited number of matching public descriptions go to the loopback model. Use research questions without personal information. The model can still pick the wrong food. Read the selected record before relying on a result.

The [source lock](sources.json) records the files used in this run. Original datasets are excluded from Git. Supply a frozen copy of the multilingual alias directory with its snapshot.json, Wikidata labels, Israel names, OFF ingredients and categories. These source files are required in SOURCES.

| Local filename | Origin |
|---|---|
| cnf.zip | [Health Canada 2026 all files](https://open.canada.ca/data/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109/resource/019f2a90-e3a9-489d-b6e1-f74f4ba1d006/download/cnf_fcen_all-files-data_2026.zip) |
| branded.zip, off-food.parquet | The USDA branded and [Open Food Facts](https://huggingface.co/datasets/openfoodfacts/product-database/tree/f8194242117b5fced464112006add3e611a1cd7b) files linked in the lock |
| foodon.owl | [FoodOn tagged ontology](https://raw.githubusercontent.com/FoodOntology/foodon/v2025-02-01/foodon.owl) |
| mmc1.docx, mmc2.docx | [Wang et al. supplements](https://pmc.ncbi.nlm.nih.gov/articles/PMC12302825/) with the locked digests |
| nutrients.xlsx, flavval.sas7bdat, fndds-ingredients-2017-18.xlsx | USDA FNDDS 2017–18 nutrient and ingredient workbooks and flavonoid survey. Extract the SAS file from the USDA archive without executing it |
| 001-library.json.gz, culinary_names.py | The frozen Nourish library migration and foodDatabase glossary exports. Only literal tables are read from the glossary |

USDA sources, the Canadian Nutrient File, Open Food Facts contributors under ODbL, FoodOn, Wikidata, Israeli reference names, the Wang supplements and individual recipe publishers retain their respective terms. This local build does not distribute the combined database. The archived domain identifies a possible publisher. It cannot establish authorship, endorsement or clinical validation.

## Review and improve

Keep the evidence and decisions in separate files. To review a line, append an entry to a local JSON Lines file and pass its path as REVIEWS on the next fresh build. Example format with illustrative IDs only.

```json
{"seq":1,"parent":42,"pos":2,"raw":"100 g spinach","target":400000007,"action":"approve","reviewer":"editor-7","reason":"The cited source specifies the raw leaf and the exact mass."}
```

Use a monotonically increasing sequence and retain the full decision history. The last action on the line wins. Reject or revoke suspends that line’s resolution until a new decision. A changed original line or unavailable target fails replay. Approval still requires a single supported mass. This is a local reviewer workflow. Shared moderation, authentication, inter-reviewer consensus, personal corrections and an automated publishing service are outside the prototype.

## Reproduce the checks

```sh
python -m unittest discover -s corpus/layers
python corpus/layers/verify.py "$KNOWLEDGE"
python corpus/layers/agent.py "$KNOWLEDGE" "Why do you think haldi means turmeric powder?"
python corpus/layers/customer_check.py "$KNOWLEDGE"
python corpus/layers/compare.py "$KNOWLEDGE"
node corpus/layers/browser_check.mjs
```

The embedding comparison requires local embeddinggemma. The browser check uses the same Chrome and Playwright setup as the base lab. See [the experiment report](results.md) for failure cases and coverage.

# Offline recipe normalization

[Full coverage report](results.md) · [Frozen input build](https://github.com/chowchowlabs/chow-chow/blob/e51fcb1/experiments/food-graph/corpus/layers/README.md)

The offline job turns an existing food evidence snapshot into a local DuckDB database of candidate references, weight evidence, nutrient profiles, experimental batch totals and a review queue. It processes every recipe position, including unmatched ones. It has no model client, embeddings, API keys, GPU requirement or journal connection. DuckDB extension downloads and autoloading are disabled. The attached input is read-only and external access is disabled after attachment.

## Reproduce

Use Python 3.12 and the frozen **knowledge.duckdb** from [PR #16](https://github.com/chowchowlabs/chow-chow/pull/16). This job starts after source ingestion and reuses interpreted labels, original ingredient text, amounts, source decisions, reference profiles, taxonomy aliases and learned weight distributions. It does not require a Ladybug server or graph file. The snapshot and the publisher data stay outside Git.

From this directory, install the pinned dependency once. The remaining commands work offline. Use an unused destination outside the checkout. The runner refuses to overwrite an existing directory.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m unittest -v
.venv/bin/python run.py /path/to/knowledge.duckdb /path/to/new-run --threads 6 --memory 8GB
```

A successful run writes `normalization.duckdb`, `coverage.md` and finally `manifest.json`. The manifest records hashes of the source snapshot, source datasets and pipeline files, execution settings and per-source counts. Discard incomplete runs without a manifest. Keep the results local for research. Source licensing and suitability for customer use need a separate review.

The [recorded run](results.md) used snapshot SHA-256 `e8d59c1a2b416e4bd4153294294816491d4587df7b3dad0ad933df750b5e554c`. A second run with ten threads and a 14 GB limit produced the same coverage report and matching order-independent row checksums for the lines, coverage, review queue and batch totals. This is a reproducibility check on the same source data. It does not measure accuracy against independently labeled recipes.

## How to read coverage

Every percentage uses the full cohort denominator. A whole recipe passes only if every original ingredient position passes. The first seven rows add ways to find candidates. The next row removes search-only and ambiguous cases. Amount passes start from that smaller set. The final row also requires compatible nutrient units and complete values. These counts include repeated pages, translations and single-ingredient recipes.

- **Candidate generation.** Match case-insensitive names, normalize Unicode, punctuation and spacing, then add Canadian and glossary aliases and the proposed [FDC vocabulary](vocabulary.tsv). Try removing a limited set of size, preparation and unit words on unmatched labels. Keep the original, normalized and simplified forms. Multiple targets remain visible. Plain butter has both salted and unsalted candidates. A single candidate can still be wrong. For example, the seed maps plain salt to table salt, which can misrepresent a particular household spoon.
- **Search expansion.** Derive candidate families from structured reference names. Traverse one shared concept through FoodOn, Wikidata or Open Food Facts using an English anchor. Suppress terms with over 32 distinct targets. These two passes never authorize nutrient calculations, even for a single suggestion. The `suggestions` table retains the intermediate concept ID where applicable. Languages and preparation qualifiers can be ambiguous.
- **Decision precedence.** Source-coded or accepted positions retain the supplied target and grams. Positions with a later decision and no accepted match stay unresolved. For everything else the job requires one direct candidate before estimating an amount. The snapshot's accepted table must reflect its latest decisions.
- **Mass.** Recheck the imported quantity, unit and remaining ingredient wording against the original. Exclude unsupported packages, ranges, optional ingredients and inconsistent amounts. Prefer explicit mass, including supported alternate gram measures, then an unambiguous reference portion, then a recipe-derived median for the same text and unit. The last step requires at least ten hosts and a 90th percentile at most twice the 10th. Keep the interval and host count. Skip volume estimates for specified preparations such as chopped or packed. These checks are conservative heuristics. They do not establish edible yield or independent observations.
- **Nutrition.** Keep profiles separate by reference ID. Align energy in kcal, protein, fat, carbohydrate and fiber in g, and sodium in mg per 100 g. Prefer FDC energy 1008, then 2048, then 2047. Conflicting, missing or invalid values stay unknown. The Canadian source supplies all six fields for 5,738 of 5,993 profiles. The historical USDA subset lacks complete fields. No profile borrows values from another food.
- **Batch screening.** Sum each reference value times grams divided by 100 only for complete recipes. Flag repeated raw ingredient lines or any single input above 10 kg for review. These thresholds are experimental. The result estimates the sum of listed inputs before cooking, draining, absorption, yield or division into servings. There is no customer publishing path.

## Inspect the output

`lines.first_pass` runs from 0 for a source decision through 6 for a concept link. `mass_pass` is 7 for explicit, 8 for reference or 9 for learned. The report's separate, one-based stage sequence is in `passes`. Use `parent,pos` to join back to `interpreted` in the exact original snapshot. The label's options may differ from the decision for a particular ingredient occurrence.

```sql
SELECT name, line_count, recipe_count
FROM coverage JOIN passes USING(stage)
WHERE cohort='web' ORDER BY stage;

SELECT q.reason, l.label, q.occurrences, q.recipes, l.choices
FROM review_queue q LEFT JOIN labels l ON q.label_id=l.id
WHERE q.reason='ambiguous' ORDER BY q.occurrences DESC LIMIT 20;

SELECT l.parent,l.pos,r.kind,r.name,l.mass_g,l.low_g,l.high_g,l.hosts
FROM lines l JOIN reference r ON l.target=r.id
WHERE l.mass_pass=9 ORDER BY l.parent,l.pos LIMIT 10;
```

The biggest opportunities in this snapshot are unresolved labels and missing or incompatible portion evidence. Review frequent gaps by language, preparation and source family. Measure false matches on held-out, independently annotated examples before extending a rule to the whole archive. An increase in candidate coverage alone cannot establish improvement in meal accuracy.

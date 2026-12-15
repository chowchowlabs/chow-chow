# Full archive graph

This is a separate, local, read-only explorer. The ten-recipe teaching demo and its personal browser profiles stay separate. No source data, patient records or generated databases are included in Git.

## Rebuild

Use Python 3.12 and a fresh local directory outside the checkout. The inputs are the frozen recipe release with its manifest and SQLite shards, and the independent USDA research snapshot with FNDDS 2021–2023, SR Legacy and Foundation Foods tables. The snapshot contains selected fields from those releases. Keep the source files static during extraction. These commands run from `experiments/food-graph`.

```sh
uv venv --python 3.12 "$HOME/.local/share/chow-chow/graph-lab/venv"
source "$HOME/.local/share/chow-chow/graph-lab/venv/bin/activate"
uv pip install -r corpus/requirements.txt
export FOOD_GRAPH_DIR="$HOME/.local/share/chow-chow/graph-lab/full"
python corpus/extract.py /path/to/releases/90f1e9aebb56fecb /path/to/usda-reference.sqlite "$FOOD_GRAPH_DIR"
python corpus/prepare.py "$FOOD_GRAPH_DIR"
python corpus/load.py "$FOOD_GRAPH_DIR"
python corpus/infer.py "$FOOD_GRAPH_DIR"
python corpus/load.py "$FOOD_GRAPH_DIR" --inferred
python corpus/check.py "$FOOD_GRAPH_DIR"
python server.py --port 18794 --corpus "$FOOD_GRAPH_DIR"
```

For an existing build use the final server command. Open [the explorer](http://127.0.0.1:18794/explore). Search by name or limit the search to recipe titles, ingredient text or USDA. Click any link to inspect the source or inference. **Explore this food** moves the focus. Browser history returns to earlier nodes. In a shell with `FOOD_GRAPH_DIR` exported, run `node smoke.mjs` using the browser prerequisites in the [demo guide](../README.md).

## What the graph means

[Ladybug](https://docs.ladybugdb.com/) stores one Food node type with source-specific IDs. A node represents a source record or parsed label, not a verified unique food. IDs are local to the release. The search index uses DuckDB and the neighborhood queries use parameterized Cypher. The API exposes fixed queries only. Raw links are paged in groups of five. Inferred evidence for one node is grouped by neighbor and paged in the browser.

| Source | Records |
| --- | ---: |
| Web recipes including 23,300 excluded by the prior recommendation flag | 2,280,092 |
| Distinct archived ingredient labels | 4,858,045 |
| USDA survey foods, ingredient references and FDC records | 15,451 |
| Web ingredient occurrences | 21,800,773 |
| USDA component links | 18,584 |
| USDA ingredient-to-FDC citation links with matching IDs | 1,822 |

Raw means as archived. The web archive had already parsed the ingredient lines. The graph retains the original wording on each occurrence along with parsed amounts, ranges, units and available weights. Missing values are unknown. USDA survey components can themselves have components. Cites links count nutrient references to each matching FDC ID. The local USDA copy retains the nutrient tables. The explorer never calculates nutritional equivalence from an inferred link.

## Second pass

| Inference | Links | Evidence |
| --- | ---: | --- |
| FORM_OF | 167,575 | Differences in Unicode normalization, casing, whitespace or punctuation. The most frequent label represents the group. |
| NAME_MATCH | 183,132 | 179,202 title matches, 810 USDA name matches and 3,120 matches to alternate description segments. |
| CONTEXT | 215,841 | Similarity between ingredient co-occurrence vectors. |
| ALIAS_HINT | 153 | Similar context plus both orders of a parenthetical expression. |

The 566,701 inferred links can overlap on the same pair. They never merge nodes. Generic descriptions, preparation notes and duplicates can all create false positives. For example, “softened” appears alongside “unsalted butter” and can pass the wording test. Treat these links as leads.

The context pass uses 32,882 labels occurring on at least 50 lines. It counts distinct recipe–label pairs, drops single co-occurrences, discounts common neighbors with inverse document frequency, then ranks normalized vectors by cosine similarity. It targets eight neighbors per label, requires similarity above 0.15 and at least five shared labels, then keeps the union of the two directions. Thresholds are exploratory. The score is neither a probability nor a measure of nutritional similarity. Rare terms are still searchable and eligible for string matching.

For a cross-check, the context model only saw recipe membership. Of 32 distinct USDA name and alternate-description pairs that both met the frequency threshold, 10 appeared among the context links. This does not estimate accuracy. The comparison set is small and includes category associations. A reviewed sample of positives and hard negatives is needed for precision estimates.

## Agentic retrieval follow-up

A small next experiment could use [Ollama tool calling](https://docs.ollama.com/capabilities/tool-calling) to search, follow a few typed links and return the supporting source IDs. Keep raw and inferred evidence separate, cap the calls and report uncertainty. An optional [LangGraph retrieval loop](https://docs.langchain.com/oss/python/langgraph/agentic-rag) can assess whether the evidence suffices and retry an ambiguous query. [Neo4j ToolsRetriever](https://neo4j.com/docs/neo4j-graphrag-python/current/user_guide_rag.html) is a useful reference for tool selection. [Microsoft GraphRAG](https://microsoft.github.io/graphrag/index/overview/) is worth evaluating separately for document collections. The explorer itself makes no model calls.

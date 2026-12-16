# Kitchen questions in Studio

The food graph is opt-in. The existing food catalog still handles single-food nutrition and portions. The graph can add a name clue to an ambiguous or unsuccessful search. It cannot change the catalog status, provide a journal reference ID or authorize an edit.

The chat tool and voice meal specialist share the same [food skill](../companion/skills/food-graph/SKILL.md) and profile-checked endpoint. Expand **How I checked the food** to inspect the returned evidence.

- For a swap, the reader follows two alternatives at the same ingredient position in one recipe. A dish word filters recipe titles. Counts describe recipe records. They cannot establish a safe exchange ratio or ingredient safety.
- Pairings come from co-use or an offline association score. A spelling can lead to a food concept or just a few original recipe contexts. Ambiguity and missing links stay explicit.
- A two-food comparison requires one proposed US reference per ingredient with a measured value for the requested nutrient and matching units. Values are per 100 g. These identities still require review.
- Each web process opens the snapshot lazily, uses up to four reader threads and a 2 GiB buffer pool, and serializes lookups. A 500 ms acquisition limit and 1.5 second per-query timeout bound contention. An unavailable reader returns a status and preserves existing catalog results.

## Enable on a development installation

Start with the usual [setup](../README.md#run-locally). Supply a compatible knowledge-04 snapshot directory containing `manifest.json` and `food.lbug`. The web container user must have read and directory traversal access. The snapshot and any redistribution rights are separate from the source code. Review source permissions and match quality before customer use.

```sh
export CHOW_GRAPH_SNAPSHOT=/absolute/path/to/knowledge-04
docker compose -f compose.yaml -f compose.food-graph.yaml up -d --build --wait web
```

The override builds a separate web image with Ladybug 0.23.1 and mounts the directory read-only. Use a new immutable directory and recreate the web service to change snapshots. Run the base Compose configuration without the override to return to catalog-only operation.

## Reproduce the local checks

Use the project Python dependencies and Ladybug 0.23.1. Build Studio with `npm ci --prefix studio/patient-studio` then `CHOW_CHOW_HOSTED=1 npm --prefix studio/patient-studio run build`.

```sh
export PYTHONPATH="$PWD" CHOW_GRAPH_ROOT="$CHOW_GRAPH_SNAPSHOT"
python -m unittest discover -s tests
node --test studio/patient-studio/tests/food-trail.mjs tests/meal-specialist.mjs
```

For the benchmark and local preview, use a disposable, migrated PostgreSQL database with an empty test journal. Set the ordinary libpq variables for the unprivileged web role, including `PGHOST=127.0.0.1`. Set `FOOD_DATABASE_URL` to a compatible local catalog and configure its read token if needed. Set `CHOW_TEST_FIXTURE=1` and `CHOW_TEST_CODE_FILE` to the private path of the synthetic account's access ID. Never use a customer account.

```sh
python scripts/food_graph_benchmark.py
python scripts/food_graph_preview.py
```

The benchmark alternates 20 warm samples per route across seven cases. The catalog column measures authenticated name searches through the Food Database service. The hybrid column uses the same path for banana and the graph endpoint for the six relationship or identity questions. The operations answer different questions. Timings include the local service calls and profile checks where applicable. They exclude answer generation, browser rendering and external network latency.

The [local text preview](http://127.0.0.1:8893/join) uses Studio with an Ollama test adapter for model calls. Sign in with the test access ID and try “What can I use instead of sour cream on tacos?” followed by “What if I need it to be dairy-free?” The default is `qwen3.8:27b` and `CHOW_TEST_MODEL` can select another local model. The preview uses only read tools for model requests. Studio still persists the test conversation. Production provider behavior, concurrent load and on-device voice require separate checks.

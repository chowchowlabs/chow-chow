# Food graph experiment

Explore how one more recipe changes an answer. This experiment runs from a checkout of Chow Chow. It has no production routes, account integration, production database connection or deployment step. Use fictional examples only. The two demo profiles are keys in the same browser's local storage. Anyone using that browser can switch between them.

## Full archive viewer

See the [full graph build and evaluation guide](corpus/README.md) for the optional LadybugDB snapshot. It adds search across food labels, recipes and USDA records, separate **Raw**, **Inferred** and **Both** views, and evidence for every proposed link. The instructions below run the smaller teaching demo without the full snapshot.

## Run locally

From the repository root, run the following command and open [the local experiment](http://127.0.0.1:18793/).

```sh
python3 experiments/food-graph/server.py
```

Python 3.9+ and a modern browser are enough for browsing, graph growth, the example questions and simple edits. For free-form descriptions, run local Ollama on port 11434 with `qwen3:4b` installed. Use `--model` to choose another installed model that supports structured output. Only the current request, visible recipe titles, ingredient vocabulary, nutrient names and open title go to the local interpreter. An unavailable model leaves browsing and supported literal queries usable. Open the experiment via the server so the browser can load shared styles, fonts and embedding weights from the checkout.

## Explore the network

Open the [graph viewer](http://127.0.0.1:18793/#graph) and press **Replay growth**. The slider walks through the initial sample in file order, followed by archive additions in insertion order and then this profile's current recipes in save order. This is a reconstruction of the selected records. It is not a chronological audit log. Replay never writes to storage.

A red node is a recipe. A blue node is an ingredient. One line represents one unique recipe–ingredient pair, even when multiple amounts were listed. Select a node or use **Find a node** to see the original quantities, neighboring nodes and the source. Select **Only neighbors** to isolate those links, or **Nutrients** to open the full estimate for a recipe. Dashed rings identify personal recipes. Zoom in to see more labels at narrow widths.

With the initial ten recipes there are 39 ingredients and 79 links. Adding pancakes takes that to 11 recipes, 40 ingredients and 86 links. Try adding another source for guacamole. It has a distinct ID even though its title matches an existing recipe.

### Optional PostgreSQL archive

With local Docker running, use the following command in place of the basic server command.

```sh
python3 experiments/food-graph/server.py --postgres
```

The server starts a disposable PostgreSQL 17 container with no network access, published ports or host mounts. The seed release is loaded into recipe and food tables with one ingredient row per occurrence. The `addition` table records the chosen archive candidates. The `active_edges` view exposes ingredients from the original recipes and those additions. The `archive` view assembles the browser snapshot and counts distinct active links.

Adding or resetting reference recipes affects the local database shared by browsers connected to this experiment. Reload another tab to see its latest state. Stopping the server normally removes the container and its changes. In the default mode, the experiment uses the bundled JSON and stores archive selections in the browser. Both modes keep personal examples in browser storage and separate them from the PostgreSQL archive. Neither mode connects to the Companion database.

The viewer lays out the small sample in memory. A full catalog would need server-side neighborhood queries and limits on the number of visible nodes.

## Watch an answer change

1. Ask **What recipes use eggs and milk?** The original ten records return banana bread and French toast.
2. Preview **Pancakes**. Click **margarine** to see a question with no previous matches, or select an ingredient already in the graph. Choose **Add recipe**. The active search runs again and now includes pancakes. The new dish reuses six ingredients, introduces one and takes the archive from 39 to 40 distinct ingredients.
3. Choose **Preview another**. Add the second guacamole to see two independent sources for the same name. Select a source before comparing portions. **Reset archive to 10** removes the additional reference records from both demo views and leaves saved personal recipes in place.
4. Ask **I ate half a serving of banana bread**. Inspect the ingredient weights, food IDs, nutrient contributions, and the underlying representation. Try **My banana bread uses half the sugar**. Review the draft and save it. Ask **What's in my usual banana bread?** and compare it with the original. Switching to Demo B hides Demo A's version.
5. With Ollama running, try **Make a new recipe named Blue bowl with 40g oats, 60g blueberries and 100g yogurt. Makes 2 servings.** Check the interpretation, save it and ask **Which dishes use blueberries?**. Select **Forget this version** to remove a saved example. Clearing site data resets both profiles and any browser-only archive selection.

## How the graph grows

`reference.json` holds the facts. The first `initialCount` records form the starting snapshot. Subsequent records are candidates for the preview. Append another record with its own ID, title, source URL, host count, servings and an ordered list of `[ingredient, amount, unit]` entries to extend the experiment. There is no dish-specific query code. Personal creations and changes become records after an explicit save. Saving the same personal title replaces that profile's previous version.

`graph.mjs` creates ingredient-to-recipe links from those records. Each recipe retains its own batch quantities. Shared ingredients are intersections of the ingredient sets. Similar dishes are ordered by intersection size divided by union size. Local text embeddings suggest possible matches when interpretation fails. The language model can propose operations and can misunderstand a description. The graph performs the lookups and arithmetic. Inspect the plan and check the actual ingredient match before accepting an estimate.

`growth.mjs` builds independent before and after views and compares the answers to the same question. The preview uses a shared pair of ingredients when possible. Search and nutrient ranking queries also replay after archive changes. Nothing retrains a model or rewrites a source record.

## Evidence and limits

- The sample is a curated selection of recurring titles from the Web Data Commons December 2024 Common Crawl recipe records in release `90f1e9aebb56fecb`. Only recommendable web records were considered. The sample retains source IDs, links, yields and normalized ingredient facts. The archive is evidence of what a publisher listed. It cannot establish what someone actually ate.
- Popularity is approximated by the number of distinct URL hostnames for the same trimmed, lowercased title, ignoring a leading `www.`. The archive has no view counts. For example, guacamole appeared on 253 hosts and banana bread on 212. This is a sample of common titles with usable amounts and yields, with no claim of a global top-ten ranking.
- The 53 food profiles use [USDA FoodData Central SR Legacy](https://fdc.nal.usda.gov/download-datasets/) values per 100 g. Aliases, generic food matches, household weights and choices among alternatives were curated for this experiment. They require independent review. Volume conversions use food-specific weights and 48 teaspoons per US cup. There is no correction for cooking losses or nutrient retention.
- Each nutrient contribution equals the batch grams times the number of servings eaten, divided by the published batch yield, times the nutrient value per 100 g divided by 100. Missing quantities, unrecognized units and unmapped foods stay visible. The app reports known subtotals and excludes incomplete estimates from rankings for that nutrient. Hummus illustrates this with eight of eleven ingredients counted for energy.
- Ingredient filters describe listed ingredients. They cannot establish allergen safety. This experiment has no validated clinical or inflammation score. Neither demo profile is suitable for patient information.

## Checks

Run from this directory. The browser smoke test uses the Studio development dependencies and an installed Google Chrome. It starts a temporary loopback server and a fresh browser context. The final command exercises PostgreSQL and free-form parsing with Ollama.

```sh
node --test graph.test.mjs
npm ci --ignore-scripts --prefix ../../studio/patient-studio
node smoke.mjs
node smoke.mjs --postgres --model
```

With access to both original data snapshots, verify the record identifiers, URLs, titles, serving yields, ingredient counts, minimum quantities, reported units, host counts and all 11 nutrient fields per food. The audit opens the source SQLite files read-only. It cannot validate the mapping from publisher ingredient wording to specific USDA foods or the household conversions.

```sh
python3 audit.py /path/to/releases/90f1e9aebb56fecb /path/to/usda-reference.sqlite --count-hosts
```

## Next experiment

Keep a set of previously answered questions and expected source links. On every proposed addition, show new answers, changed estimates, lost matches and unresolved quantities. Review changes against weighed examples before promoting them to a new shared release. A personal correction should stay local unless its author separately submits a source-backed suggestion. A future community review queue would need evidence, human review, a visible revision history and rollback. None of that requires sharing an individual's meal history.

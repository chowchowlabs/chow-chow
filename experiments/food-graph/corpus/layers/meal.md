# L5 · Mira’s local meal journal

[Try a meal](http://127.0.0.1:18798/), [inspect saved examples](http://127.0.0.1:18798/#journal) or [review remembered weights](http://127.0.0.1:18798/#memory). The lab runs separately from the deployed app. It uses a synthetic identity and has no login. Anyone with access to the local service can see this test journal. Use fictional data only.

## Run

Build the [shared graph](README.md) first. From the food-graph experiment, use its Python environment and local Ollama with `gemma3:270m`. The alternatives are `--model qwen3:4b` and `--model rules` for a fully model-free run. Keep the reference viewer on port 18796 for the optional evidence links. Start the journal with a new local folder outside the graph and checkout.

```sh
python corpus/layers/meal_lab.py "$KNOWLEDGE" "$HOME/.local/share/chow-chow/graph-lab/personal-demo"
```

Use **I used one cup of flour**. Choose all-purpose flour. With energy selected, the next question asks how much of the batch you ate. Enter **2 of 8** for one quarter of an evenly divided batch. Then match the flour reference. Select a recipe estimate or answer **I weighed 132 g**. Choosing **Remember** proposes a personal measurement. It takes effect when the meal is saved. Open a food row before saving to change the ingredient or its amount. **Repeat my last meal** or **Repeat meal #2** retrieves a saved recipe and asks how much was eaten this time. The phrase “my usual” is supported as an answer when a remembered amount is offered.

## Why this question?

Try **I ate 1 cup rolled oats and 1 cup all purpose flour** and select rolled oats #402346396. With Energy selected, the oats weight comes next. With Sodium selected, the flour reference takes priority because the options include self-rising flour. Open **Why this question?** to compare the alternatives. Each answer triggers a new comparison.

The planner considers the next answerable question for every food plus the shared batch fraction. Serving conflicts come first. With a partially understood batch, a portion question can precede an unclear ingredient when the supported subtotal alone spans more than the goal limit. This lower bound applies only to nonnegative nutrients. A missing reference for a clearly identified food also favors asking about the portion, since its contribution cannot be bounded. Keep that reference gap visible. For comparable questions, priority equals the variance in expected meal totals across possible replies, multiplied by a useful-answer weight and divided by effort. Source order breaks ties. Only the selected metric enters this calculation.

The scenarios use equal weights for plausible reference profiles, the learned lower, median and upper weights, available reference and personal portions, or quarter, half and full batch fractions. These are planning assumptions. A batch fraction affects every item together. Other food amounts are treated as independent. The weights and effort in [priority.py](priority.py) are uncalibrated. The priority is a relative score in squared nutrient units. It cannot quantify the actual error in a meal.

Quick review is off by default. When enabled, it can skip remaining weight questions only after identities and share are known. Each proposed conversion needs at least ten sites, a 90th percentile at most twice the 10th, no conflicting reference and no personal weight waiting for confirmation. Combined interval width must stay within 20 kcal and the chosen limit of 1 g protein, 2 g carbs, 1 g fat, 0.5 g fiber or 50 mg sodium. These are demo settings. Every proposed weight is visible, editable and requires review before saving. Leaving the batch fraction unknown ends the review with totals withheld.

Wang FII mode adds clearly labeled USDA 2017–18 references whose food code and normalized description match Wang Table S1 and whose comparison status is reproduced. Each raw S1 value is scaled by grams divided by 100. A missing match withholds the whole FII sum. Modern profiles receive no score by name transfer. Quick review is disabled for this experimental measure. It cannot predict an individual's inflammatory response.

## Optional Haiku comparison

Only the meal lab uses this switch. To offer Haiku, install the repository's Companion dependencies, set `PYTHONPATH` to include the checkout root and inject `ANTHROPIC_API_KEY` into the server process from a secret manager. Keep credentials out of the checkout and shell history. Launch with `--enable-haiku`. Each meal still requires its own opt-in. The browser clears the selection on submission. The existing Companion Messages client receives only the marked current fictional description and the classification prompt. The key stays on the server. No Codex provider changes or proxy are needed.

The same 20 synthetic descriptions yielded the following results before the user confirmed any splits. The test requires every food phrase, quantity, unit and order to match. Eleven descriptions needed rules alone. Median time covers the nine model calls per model.

| Parser | Exact descriptions | Median model call |
| --- | ---: | ---: |
| Rules | 15/20 | — |
| Rules + Gemma 3 270M | 16/20 | 128 ms |
| Rules + Qwen3 4B | 15/20 | 239 ms |
| Rules + Claude Haiku 5.5 | 20/20 | 1,292 ms |

This is a small development set used during prompt iteration. It measures phrase parsing only. An independent evaluation needs unseen descriptions, verified food identities, weighed meals and question counts.

## Evidence and privacy

Mira’s SQLite file represents the private layer. Meal rows have ordered links to public Food IDs through ate. The measured table records grams per unit and the originating meal. An exact match on user, source food ID, normalized term and unit is required. A prior is offered for confirmation and remains an estimate. Forgetting disables its reuse without editing the saved historical meal. Rowan is a second synthetic identity used only in temporary tests. This local prototype has no multi-user access controls, encryption service or production journal integration.

Rules handle explicit quantities, servings, batch wording and clear separators. For ambiguous conjunctions, the selected model can only return keep or split decisions. A suggested split requires confirmation. If the model is unavailable, the original wording goes through the rules. The calculator never takes generated weights or nutrients. Bounded lookups identify references, learned weights, portions and source formulas. The user selects ambiguous records. Suggested ingredients from other recipes never enter a meal automatically. A named USDA prepared food represents the selected reference formula. It cannot prove what a particular cook put in it.

The calculator scales energy, protein, fat, carbohydrate, fiber and sodium by consumed grams, or uses complete L4 recipe servings. It prefers the source energy value, falling back to specific then general Atwater energy where necessary. Missing nutrients stay unavailable. An unresolved ingredient, serving fraction or mass prevents a complete meal total. The graph range propagates the 10th and 90th percentiles of site medians through fixed nutrient profiles. It excludes uncertainty in identity, cooking yield, serving distribution and food composition. A reported weight is evidence of what the user entered, with no connected scale verification.

## What the tests show

The synthetic meal exercise passed 19 scripted conversations. Seven used reported weights, seven used estimates and five withheld totals. The median conversation required two follow-ups. Each scenario supplies the intended profile as an answer when prompted. The expected energy values are manual calculations from the same reference profiles. This tests parsing, decisions, source retrieval, scaling and abstention. It cannot measure real users’ food recognition or nutritional accuracy.

For all-purpose flour, omitting one fifth of websites by stable host hash yielded a training median of 125 g per cup and a middle 80% range of 120–140 g. Of 129 held-out website medians, 109 fell within that range. The median absolute error was 5 g. The full graph includes 4,554 observations from 529 websites.

In a second replay, 71 held-out websites had multiple distinct recipe titles. Use one title per site, chosen by stable hash, as a stand-in for a prior measurement. Evaluate the remaining 600 titles with equal weight per website. Compared with the shared median, the prior lowered mean absolute error on 31 sites, tied on 17 and increased it on 23. Median site error moved from 5.33 g to 4.98 g. A website can reuse published material and is only a proxy for a person. A weighed, independently annotated household study would be needed to estimate accuracy in people.

## Reproduce

```sh
python -m unittest discover -s corpus/layers
python corpus/layers/meal_check.py "$KNOWLEDGE"
python corpus/layers/model_check.py
# Optional, when Companion and its server-side credential are available
PYTHONPATH="$PWD/../.." python corpus/layers/model_check.py --haiku
python corpus/layers/meal_holdout.py "$KNOWLEDGE"
python corpus/layers/question_holdout.py "$KNOWLEDGE"
# Start a disposable server in a separate terminal for the Chrome flow.
python corpus/layers/meal_lab.py "$KNOWLEDGE" "$(mktemp -d)" --port 18799
node corpus/layers/meal_browser.mjs
```

The browser test requires an empty disposable profile. It exercises a measured correction, explicit recall, forgetting, meal replay, incomplete logging, dark appearance and an enlarged 320-pixel layout. CLI conversations and isolation checks use throwaway directories.

## Journal MCP integration

The Codex journal can import [journal_graph.py](journal_graph.py) directly from this directory. It opens the published LadybugDB and DuckDB files read-only. Only the journal API process needs this Python directory on its import path and the snapshot mount. The conversation model chooses the next operation. No Haiku, Ollama, extra HTTP server, SQL from the model or personal journal files are needed.

`JournalGraph(root).run(name, args, memory)` accepts six bounded operations. Search returns candidate graph IDs. Expansion follows at most three levels and 32 links. Similarity compares measured nutrient neighbors, observed recipe variants or alias evidence. Quantity estimates use the central range of host medians. Nutrition scales a chosen source profile by grams or measured recipe servings and withholds any incomplete nutrient total. Clarification uses the same one-step planner as the meal lab. Graph IDs and journal FDC IDs have separate namespaces.

The caller supplies an optional per-request map of normalized food name and household unit to personal grams per unit. No owner identifier enters the shared graph. The journal gateway owns the seventh tool for explicit measurement consent and forgetting. Neither graph search nor the research score authorizes a journal write.


### Choosing one follow-up

Pass the full list to `rank_clarifications`. Use `share=1` for the whole recipe or a direct serving. Omit the fraction for an unknown share of a batch. Only mark clear foods as `identified`. This lets the planner use a single matching profile and exact reference portion for planning. Use `unclear=True` for uncertain speech. Ask for the original ingredient without suggesting a guess or using the noisy text for nutrition.

For example, try these calls with an open JournalGraph instance named `graph`.

```python
items = [
    dict(food="boiled lentils without salt", identified=True, quantity=300, unit="g"),
    dict(food="healthy", unclear=True, quantity=1, unit="tsp"),
]
for args in (dict(items=items), dict(items=items, share=0.25)):
    plan = graph.run("rank_clarifications", args)
    print(plan["next_question"], plan["questions"][0]["reason"])
```

The first question concerns the portion. Once the quarter is known, check the possible transcription. Set `deferred` on a detail the customer cannot supply, or `share_deferred` if they cannot estimate their share. A null question ends this round. Unavailable references, deferred information and suggested estimates stay separate from logged nutrition. Only enable `allow_estimates` with explicit permission to approximate. It applies the combined quick-review limits above.

### One-question replay

[question_holdout.py](question_holdout.py) builds synthetic two-food comparisons from different FDC proxies on each held-out website. It fits medians and ranges using only training sites. Each food uses one reported household unit. A simulated perfect answer fixes the selected weight. The remaining absolute calorie error comes from the other food's median weight versus the site's reported weight, using the same reference energy in both calculations. Each site has equal weight. A random question averages the two possible choices.

On the development snapshot, the planner left 11.09 kcal of mean error versus 24.12 kcal for random selection across 1,264 pairs from 95 sites. It improved 74 site averages, tied 7 and worsened 14. These pairs share observations. This exercises the existing weight ranking, independent of the new batch and transcription rules. It cannot measure real customers' recall, response rates, ingredient recognition, or overall meal accuracy.

### Private follow-up history

The journal supplies optional per-request evidence to `JournalGraph.run` through its server-only `profile` argument. Tool arguments cannot set this field. The shared snapshot and its caches never store customer observations.

- For a direct serving, set `direct=true` and `share=1`. A recurring portion may be offered for confirmation only for a known food with a missing amount and a compatible reference. Batch ingredients, explicit amounts, possible transcription errors and label conflicts keep their existing handling.
- For a scored question, update the useful-answer weight to `(3 × prior + answered) / (3 + observed)`. Keep the same nutrient variance and effort calculation. The three prior observations are a prototype setting. A response weight is a planning heuristic, independent of the food's measured nutrition.
- When only a household weight remains, two or more recent observations with fewer than half answered can replace another request for grams with a choice between a supported estimate and leaving the weight open. Neither option is selected automatically.

For the same half cup of rolled oats and one and a half tablespoons of peanut butter, two explicit skips lower the oat question's weight from 0.85 to 0.51. That moves peanut butter ahead in this snapshot. A different amount or nutrient goal can change the order. The journal replay uses a fictional customer and tests fresh-owner isolation.

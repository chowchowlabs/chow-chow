# L5 · Mira’s local meal journal

[Try a meal](http://127.0.0.1:18798/), [inspect saved examples](http://127.0.0.1:18798/#journal) or [review remembered weights](http://127.0.0.1:18798/#memory). The lab runs separately from the deployed app. It uses a synthetic identity and has no login. Anyone with access to the local service can see this test journal. Use fictional data only.

## Run

Build the [shared graph](README.md) first. From the food-graph experiment, use its Python environment and a local Ollama server with qwen3:4b. Keep the reference viewer on port 18796 for the optional evidence links. Start the journal with a new local folder outside the graph and checkout.

```sh
python corpus/layers/meal_lab.py "$KNOWLEDGE" "$HOME/.local/share/chow-chow/graph-lab/personal-demo"
```

Use **I used one cup of flour**. Choose the flour type, then match its reference description. Select a recipe estimate or answer **I weighed 132 g**. Choosing **Remember** proposes a personal measurement. It takes effect when the meal is saved. Enter **2 of 8** to log one quarter of a uniformly divided batch. Open a food row before saving to change the ingredient or its amount. **Repeat my last meal** or **Repeat meal #2** retrieves a saved recipe and asks how much was eaten this time. The phrase “my usual” is supported as an answer when a remembered amount is offered.

## Evidence and privacy

Mira’s SQLite file represents the private layer. Meal rows have ordered links to public Food IDs through ate. The measured table records grams per unit and the originating meal. An exact match on user, source food ID, normalized term and unit is required. A prior is offered for confirmation and remains an estimate. Forgetting disables its reuse without editing the saved historical meal. Rowan is a second synthetic identity used only in temporary tests. This local prototype has no multi-user access controls, encryption service or production journal integration.

The local model proposes the food phrase boundaries and whether the statement describes a batch. The parser checks against the original words and reads the explicit numbers. Bounded lookups identify references, learned weights, portions and source formulas. The user selects ambiguous records. Suggested ingredients from other recipes never enter a meal automatically. A named USDA prepared food represents the selected reference formula. It cannot prove what a particular cook put in it.

The calculator scales energy, protein, fat, carbohydrate, fiber and sodium by consumed grams, or uses complete L4 recipe servings. It prefers the source energy value, falling back to specific then general Atwater energy where necessary. Missing nutrients stay unavailable. An unresolved ingredient, serving fraction or mass prevents a complete meal total. The graph range propagates the 10th and 90th percentiles of site medians through fixed nutrient profiles. It excludes uncertainty in identity, cooking yield, serving distribution and food composition. A reported weight is evidence of what the user entered, with no connected scale verification.

## What the tests show

The synthetic meal exercise passed 19 scripted conversations. Seven used reported weights, seven used estimates and five withheld totals. The median conversation required two follow-ups. Each scenario supplies the intended profile as an answer when prompted. The expected energy values are manual calculations from the same reference profiles. This tests parsing, decisions, source retrieval, scaling and abstention. It cannot measure real users’ food recognition or nutritional accuracy.

For all-purpose flour, omitting one fifth of websites by stable host hash yielded a training median of 125 g per cup and a middle 80% range of 120–140 g. Of 129 held-out website medians, 109 fell within that range. The median absolute error was 5 g. The full graph includes 4,554 observations from 529 websites.

In a second replay, 71 held-out websites had multiple distinct recipe titles. Use one title per site, chosen by stable hash, as a stand-in for a prior measurement. Evaluate the remaining 600 titles with equal weight per website. Compared with the shared median, the prior lowered mean absolute error on 31 sites, tied on 17 and increased it on 23. Median site error moved from 5.33 g to 4.98 g. A website can reuse published material and is only a proxy for a person. A weighed, independently annotated household study would be needed to estimate accuracy in people.

## Reproduce

```sh
python -m unittest discover -s corpus/layers
python corpus/layers/meal_check.py "$KNOWLEDGE"
python corpus/layers/meal_holdout.py "$KNOWLEDGE"
# Start a disposable server in a separate terminal for the Chrome flow.
python corpus/layers/meal_lab.py "$KNOWLEDGE" "$(mktemp -d)" --port 18799
node corpus/layers/meal_browser.mjs
```

The browser test requires an empty disposable profile. It exercises a measured correction, explicit recall, forgetting, meal replay, incomplete logging, dark appearance and an enlarged 320-pixel layout. CLI conversations and isolation checks use throwaway directories.

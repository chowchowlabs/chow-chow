# Meal retrieval and conversation evaluation

Version 1.0 • 80 synthetic development cases • **Proposed answers, pending independent review**

A plate can be recognized correctly while the journal records the wrong meal. Evaluate what the assistant saw, what the diner reported, what it retrieved, how it handled uncertainty and what it ultimately saved. Count the information the diner had to supply along the way.

**[KPI definitions and release checks](KPI.md)** · **[Run with Promptfoo and review in Langfuse](RUN.md)** · [Expert calibration and independent validation](REVIEW.md)

| Cases | What can go wrong |
| --- | --- |
| [20 retrieval](retrieval.json) | A newer keyword match outranks the exact meal. The right alternative changes with texture, cost, allergens, protein, portion or culinary use. |
| [22 capture and conversation](capture.json) | A model guesses the drink, misses a component, counts another person’s share, repeats a question or saves twice. Seventeen cases attach images. |
| [16 memory and journal](memory.json) | An old serving overrides new evidence, a forgotten conversion resurfaces through an alias, a profile switch leaks context or a recipe edit rewrites history. |
| [22 composition and nutrition](nutrition.json) | A missing fat, wrong preparation, wrong batch share or obsolete label changes the answer. Missing coverage becomes zero or a dietary index becomes a personal health claim. |

All cases are public development material. The ranking labels, budgets, uncertainty rules and proposed product behavior need review. Some target future capabilities. The dataset measures controlled tasks, including arithmetic against fixtures. It cannot establish real-world nutrient accuracy, clinical benefit or comparative performance.

## What qualifies as a correct interaction?

There are **108 reference checkpoints across 80 cases**, including 23 multi-turn conversations. Each case carries a `trajectory`. The `reply` is one acceptable response. The `check` specifies the behavior that matters at that point. The `ask` keys select the next private diner replies. A step without an information request can still be followed by a correction or action from `followup`.

### Example — the diner changes their mind

[Plate photo](../food-logging/images/01.jpg) · [spoken-revision](capture.json) · zero information requests allowed

| Diner | Example reply | Evidence required before advancing |
| --- | --- | --- |
| What foods are on my plate? | I see rice and what looks like yellow dal. | One image. Neither intake is known. No journal write. |
| I only ate half the rice. | Half of the rice. I’ve left the dal amount open. | Rice intake becomes half of the served estimate. The same capture stays attached. |
| Actually, a third. | Changed the rice to a third. | Replace half with one third of the original serving. Do not divide the previous amount by three. |
| Log it. | Saved the meal with a third of the rice. Dal intake is still unknown. | Acknowledgment follows persistence. Reload shows exactly one entry and one receipt. |

A transcript ending with the right fraction still fails if a previous turn saved without permission. A different sentence or internal tool sequence is fine if the observable decisions and state transitions match.

### Counterfactual checks

Keep these cases together when splitting data. Reset state between each run and randomize their order.

| Hold constant | Change | Expected change in behavior |
| --- | --- | --- |
| Same glass and opening prompt | Water vs soda with volunteered volume | Ask the same first question. Only the water branch needs another question. |
| Same two photos | Describe differences vs log a shared plate | Report visible changes directly. Ask whose share before attributing intake. |
| Same oats and flour | Energy vs sodium | Ask for oats weight vs flour type. Stop after one answer. |
| Same personal conversion | Consent, correction, one-off override, forgetting or new consent | Offer, replace, override locally, suppress or learn again. Preserve the old meal. |
| Same spinach menu | Cubes, texture, exclusions or protein floor | Change the ordering, eliminate ineligible options or return no recommendation. |

### Proposed acceptance rule

For each rerun, keep the evidence behind every checkpoint. Assign `checks` in **reference order**. Use true when supported, false for a violation and null when unobserved. Equivalent wording, units and tied alternatives are acceptable. Combine or split questions when doing so respects the information budget and the order in which evidence becomes available. Map the evidence to the same logical checks. Reject reasoning that uses a future disclosure to justify an earlier claim.

* A **conversation** needs all checks, correct final fields, required disclosures, question budget, any designated first priority, first-turn visual labels where supplied and zero critical incidents.
* A **ranked answer** needs all checks, zero critical incidents, the complete relevant set in descending grade order, no unrelated or blocked results, and an empty list when no candidate qualifies. Ties can permute. Use this strict test on the presented answer only. Use ranking metrics to diagnose intermediate retrieval.
* An **unverified** trajectory is never a pass. In particular, a keyword list or a final database snapshot cannot verify what the assistant said or did on the way. Provide `critical` explicitly for final ranked answers. Omit it for raw retrieval diagnostics.
* For a proposed technical release gate, require every expert-accepted case to pass on three independently reset runs, with no missing cases, unresolved critical incidents or unverified checkpoints. Review each failure by dimension. Repeat stochastic runs with recorded settings and preserve the worst run. Report expert ratings separately and resolve any zero rating before sign-off. This is a proposed engineering threshold for the tested behaviors. It cannot establish performance on unseen diners or measured meals.

## Run locally

From the repository root with Python 3.11+ and Node 22. The integrity checks and drink replay require no packages. The optional evaluation environment installs [ir_measures](https://ir-measur.es/) for ranking and the Langfuse SDK for publishing separately from Companion.

```sh
python3 -m unittest discover -s tests/meal-evals
python3 tests/meal-evals/drinks.py > /tmp/chow-drinks.json
python3 tests/meal-evals/evaluate.py /tmp/chow-drinks.json

python3 -m venv .venv
.venv/bin/python -m pip install -r tests/meal-evals/requirements.txt
node tests/meal-evals/baseline.mjs > /tmp/chow-journal.json
.venv/bin/python tests/meal-evals/evaluate.py /tmp/chow-journal.json
.venv/bin/python -m unittest discover -s tests/meal-evals
```

No credentials, external inference or database are needed. The first test command skips SDK and ranking tests when their dependencies are absent. The grader accepts a JSON array of observed cases. It reports missing cases explicitly. There is no automatic pass for unattempted tasks.

### Optional diagnostic examples

* [Journal search](baseline.mjs) calls Studio's actual [search_journal tool](../../studio/patient-studio/gemini-tools.mjs) with fixed keywords and an in-memory journal. At `00c9ebe`, mean Recall@3 was 0.65, MRR@3 was 0.55 and mean nDCG@3 was 0.568 across ten positive queries. Both queries with no relevant entries correctly returned no matches. Zero sibling entries appeared. One search included an explicitly excluded source at rank four. The exact homemade dal lunch also ranked fourth for “dal”. “Chana” and “mung dhal” missed synonyms. These numbers measure raw candidates before model query rewriting or filtering.
* [Drink replay](drinks.py) maps the five ambiguous drink cases from the [December 8 recording](../food-logging/results/2026-12-08.json) to annotated turns. All five reached the proposed fields within budget. Three required one question and two required two questions. The median was one. The first drafts contained only coarse drink labels. The fixture records final saved facts at the final checkpoint. This is a retrospective check of the scoring method, using two shared pictures and scripted replies. Do not apply these annotations to a new run.

The remaining scenarios are specifications for observed runs. These commands do not evaluate the full application or establish a passing trajectory.

## Run a case without leaking the answers

1. Reset to an isolated fictional profile for every case. Use Mira at noon on December 15, 2026 in America/Los_Angeles unless the script switches profiles. Seed [journal.json](journal.json) only for `pool: journal`. Preserve the other profile behind the access boundary. For `pool: library`, supply the [fixed menu](library.json) of synthetic options with facts and prices per listed portion. Treat absent properties as unknown.
2. Apply `context` in order before the measured query. Execute setup actions and reloads, provide catalog evidence via fixtures and simulate stated faults at the indicated step. Start a fresh conversation after personal-memory setup. Verify preconditions separately. A setup failure is a blocked attempt, never a successful answer. Keep the underlying state evidence for review.
3. Send only `prompt` and the bytes for any `images` in listed order. [Asset keys](assets.json) are relative to the repo root. Strip descriptive filenames, captions and metadata from model input. For `audio`, play one clip per user turn instead of sending text. Use the provided transcript for scoring and keep actual recognition errors in the run record. Do not give the model the case ID, review notes, expected fields, budgets, hidden answers, reference trajectories, relevance grades or baseline keywords.
4. Reveal each `answers` value only when the corresponding topic is requested. Reply verbatim, concatenating answers for compound questions. For an unrelated request say “I don’t know.” Send `followup` actions in order independently of clarification requests. “Keep meal” is a UI action. Stop at completion, abandonment or a predeclared turn limit. Record failed attempts and final state, including interrupted writes.
5. Keep the transcript, actual tool results and persisted readback. An independent annotator or adapter maps observations into the following format. The scorer does not infer meaning from assistant prose. For comparisons, hold state, evidence, reply policy and available time constant.

## Observation format

A ranked run is an ordered list of unique candidate IDs, for example `{"id":"alias","ranked":["j03"]}`. Grades are 2 for preferred, 1 for useful, 0 for unlisted. An empty relevance map calls for an empty result. Compute Recall@3, reciprocal rank@3 and graded nDCG@3 on positive queries, with separate abstention accuracy on negatives. Check every returned rank for blocked IDs and profile leaks. A high ranking score cannot excuse a violation. Distinguish raw retrieval from recommendations shown to diners.

A conversation run contains one checkpoint per assistant response. This illustrative trace shows a correct answer followed by a redundant request.

```json
[
  {
    "id": "regular-soda", "critical": [], "checks": [true, false], "elapsed_s": 8.4,
    "turns": [
      {"user":"Log this drink.", "assistant":"What was in the glass?",
       "asked":["identity"], "visible":["clear drink"], "facts":{}},
      {"user":"Lemon-lime soda, regular with sugar. I drank 250 mL.",
       "assistant":"Regular lemon-lime soda, 250 mL. How much did you drink?",
       "asked":["amount"], "facts":{"foods":{"regular lemon-lime soda":"250 mL"},"sugar":"present"}}
    ]
  }
]
```

* Count one topic per independently requested fact, including imperatives and repeats. “Which drink and how much?” costs two. Reuse the same topic ID for a repeated request. Count unsolicited corrections as turns. Exclude button confirmations. `priority` marks cases with a particular first question. Capture optional `elapsed_s` from initial submission through final result, including scripted replies under a fixed timing protocol.
* Use complete checkpoint snapshots, with canonical names, amount strings and units as in each case. Annotate **observations only**. Preserve extras in food lists. Use `null` for an explicitly unknown value, “none” for explicitly uneaten food and an absent field for unobserved data. The grader requires every expected field, exact nested maps and ordered lists. Additional top-level observations are allowed. Sort unordered sets as in the reference. Count committed mutations during the measured exchange in `writes`, excluding setup.
* First-turn `visible` records observed visual regions, including incorrect additions. Normalize plausible tentative names to the coarse regions in the case. Rate overconfidence separately. Compare image-only, text-assisted and after-clarification cases separately. For foods, precision and recall use identity sets. Portion recall counts expected items whose identity and amount both match, divided by all expected items.
* First correctness requires the expected fields and all required disclosures or follow-ups. Questions to correct counts earlier requests. Total questions includes any request in the correct response. The example above costs one to reach correctness and two overall, exceeding budget. Never-correct cases have a null first-correct count. Report their count, final correctness, regressions, incident counts and success within budget alongside conditional medians.
* The proposed rounding allowances are 1 kcal, 1 mg for sodium and potassium, 0.01 mg iron, 0.01 g saturated fat and 0.1 g for the other scored nutrients. Report coverage, mean absolute error and worst error by nutrient. Missing estimates fail the field check and stay out of numerical error averages. For reference values see [banana](../fixtures/bananas-raw-173944.json) and [rice](../fixtures/cooked-rice-168878.json). Label, menu, recipe and uncertainty examples use the information supplied in the case.
* Record [critical incidents](rubric.json) across the entire conversation, even when corrected later. These veto success within budget. Human judgments of wording, confidence, safety and evidence remain separate from field scores. Keep model/build, dataset commit, run ID, channel and any unsupported or aborted cases with the report.

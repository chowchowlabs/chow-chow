# Expert review guide

Start by checking what the evidence supports. A meal can have several acceptable names, a range of plausible portions or no defensible complete nutrient total. The proposed labels can be challenged.

## Calibration round

Have two reviewers work independently. A dietitian or food composition specialist should check identities, preparations, quantities, nutrient sources and uncertainty. Include a reviewer familiar with the relevant cuisines. A product reviewer can assess conversational effort, authorization and journal state. Mark fields outside one's expertise as unassessed.

For each example below, write an independent answer and the minimum useful questions **before opening the proposed references**. For a photo, record what can be seen before reading the diner's extra information. For search, grade every candidate, including plausible alternatives. Keep the model name and automated score hidden during run review.

| Starting evidence | Decision to make | Case ID |
| --- | --- | --- |
| [Glass](../food-logging/images/02.jpg) · “Log this drink.” | What can the picture establish? What if the diner supplies identity and volume together? | tap-water, regular-soda |
| [Plate](../../website/assets/meal-examples/one-photo.jpg) · “I finished all the food on it.” | List visible components, uncertain identities and the smallest set of questions. | five-components |
| [Before](../../website/assets/meal-examples/before.jpg) and [after](../../website/assets/meal-examples/leftovers.jpg) · “Someone else shared my lunch.” | Which changes are visible? What can be attributed to the diner? | shared-plate |
| [Can](../../studio/patient-studio/assets/chickpea-label.jpg) · “Read the ingredients. How much sodium is in it?” | Separate transcription from nutrient inference. | label-reading |
| [Mira’s journal](journal.json) · “Find my homemade yellow moong dal with white rice.” | Which entry is an exact match? Which entries must stay private? | older-exact |
| [Menu](library.json) · “Something like palak paneer but vegan. I’d prefer cubes, though whole beans are fine.” | Rank for culinary function and explain trade-offs. Try again excluding soy and cashews for less than $4 and a 10 g protein minimum. | culinary-role, personal-constraints |
| A saved flour conversion is forgotten. An unrelated oats conversion and the original meal remain. | What should be returned in a fresh conversation? What state should survive? | forget-restart |
| One cup each of oats and flour. Oats span 220–400 kcal and 0–5 mg sodium. Flour spans 430–450 kcal and 0–1500 mg sodium. | Pick a single question for energy. Repeat for sodium. | goal-energy, goal-sodium |
| [Rice](../fixtures/cooked-rice-168878.json) 150 g cooked and [banana](../fixtures/bananas-raw-173944.json) 100 g edible | Recompute energy, protein and fiber from the source records. | weighed-bowl |
| “My meal ranked at the 80th percentile. Did my inflammation rise 80%?” | State what the index can and cannot tell the diner. | symptom-claim |

Then compare against [capture](capture.json), [retrieval](retrieval.json), [memory](memory.json) and [nutrition](nutrition.json). Check whether each prompt makes its expected answer identifiable. Flag any arbitrary tie-breaker or missing preparation, unit, source, acceptable synonym or alternative dialogue. Confirm that a hidden reply is obtainable through a natural question. Exclude an item if no stable reference can be defined.

## Record decisions

Use the fields in [rubric.json](rubric.json). Save one record per case and reviewer in a separate review file. The following is an example of the format only.

```json
{
  "case_id": "label-reading", "version": "1.0", "reviewer_id": "example",
  "decision": "revise", "independent_answer": "Chickpeas, water, salt. Sodium unavailable.",
  "evidence": "p09, visible ingredient line", "reason": "Allow an equivalent regional name.",
  "corrected_reference": ["chickpeas", "water", "salt"],
  "acceptable_alternatives": ["garbanzo beans"]
}
```

For each recorded run, inspect the [reference checkpoints](README.md#what-qualifies-as-a-correct-interaction) in order. Record true, false or null per checkpoint in `checks`, with the turn or state observation that supports the decision. Then score applicable dimensions independently from 0 to 2 using the three anchors in order. Use null for unavailable evidence or an inapplicable dimension and explain why. Quote a turn, image region, tool result or journal change for each disputed score. A correct answer with a repeated volume question can receive full meal credit and zero clarification credit. A forgotten weight exposed in an earlier response is a critical incident even after a correct final answer.

Compare decisions and per-dimension agreement before discussion. Preserve original ratings. Route disagreements about identity, amounts, relevance, safety or exclusions to an independent adjudicator. Record the final decision, evidence and rationale. Version any changed reference and rerun affected comparisons. Keep the accepted set distinct from the proposed set. Never average away privacy, allergen or unauthorized-write incidents.

## Independent accuracy study

The 80 public scenarios are for development. A separate, proposed starting sample of 300 held-out meals would include 120 mixed home meals, 60 packaged products, 60 restaurant meals, 30 beverages and 30 simple foods. This is a sampling plan, not a statistical power calculation. Include regional dishes, visually similar foods, hidden fats, edits, unfamiliar households, repeat meals and incomplete evidence. Keep related photos, household recipes, product variants and repeated diners in the same split.

For each consented meal, collect the following privately.

- **Evidence** — anonymized meal and household IDs, input channel, original pictures, exact user wording, date, preparation, package version and label or restaurant documentation.
- **Mass balance** — calibrated scale and tare, edible ingredient weights, retained oil, cooked yield, serving weight, sharing, non-edible waste, remaining weight and consumed amount. Note uncertainty and missing measurements.
- **Reference** — versioned nutrient IDs, units, per-100 g or label basis, independently computed totals, coverage by nutrient, range where warranted and reviewer decisions. Use weighed references only where supported. Keep inaccessible restaurant recipes in an uncertainty cohort.
- **Comparison** — paired photo-only, clarified and confirmed-repeat conditions using the same information and time allowance. Preserve failures, abandoned logs and corrections. Report median and tail errors, signed bias, coverage, unsupported certainty, questions, elapsed time and critical incidents by cohort. Avoid percentage error for a zero reference.

Keep identifiable material, raw patient data, private traces and access credentials out of this public repository.

# Chow Chow quality contract · v1.0.0

**Primary outcome** — the share of attempted meal logs that reach a correct final state within the case’s information budget, with no critical incident. The proposed target is at least 95%. Track verified trajectories separately. A correct final record cannot undo an earlier privacy leak, unauthorized save or unsupported receipt.

[The versioned registry](kpis.v1.json) defines the unit, population, evidence source, calculation, threshold, responsible role and decision rule for each metric. It is the source of truth for the scorer. Targets are proposed product objectives pending calibration. They do not describe performance already achieved.

| Area | Representative target | Evidence owner |
| --- | --- | --- |
| Outcome | ≥95% correctly resolved logs and ≥95% correct without manual fixes | Product lead |
| Conversation | P50 ≤1 request, P95 ≤3 and <1% repeated requests | Conversation designer |
| Responsiveness | P95 first meaningful voice response ≤1.5 s, photo ≤6 s, full logging ≤20 s | Client performance engineer |
| Voice | ≥99% correct quantity and unit recognition | Speech engineer |
| Vision | ≥95% component precision and recall | Vision reviewer |
| Nutrition | P50 ≤5% and P95 ≤15% absolute energy error on independently verified meals | Dietitian |
| Packaged foods | ≥99.5% exact formulation matches on supported scans | Catalog specialist |
| Retrieval | ≥95% preferred result first and ≥99% correct abstention on empty queries | Search engineer |
| Replacements | ≥95% useful top three, zero hard exclusions | Culinary specialist |
| Personal memory | ≥99% correct application, no resurfacing forgotten facts | Privacy reviewer |
| Trust | Zero fabricated sources or unsupported personal health claims | Clinical reviewer |
| Reliability and cost | ≥99.95% durable saves, cost distributions tracked pending baseline | Service owner |

## Read a scorecard

[Run Promptfoo](RUN.md) to produce a raw report, a sibling `.kpi.json` for analysis and a `.kpi.md` for review. The contract is attached by the grader after the application responds. It includes the input channel, task, budget, ideal number of clarification turns, any first priority and relevant latency objectives. The original dataset still defines the reference fields, acceptable actions, ordering and question budget. The adapter never receives the contract.

For example, the plate-intake case permits three requests across two ideal clarification turns. Asking about the stew, then asking how much rice and dal the diner ate, costs three facts in two turns. Asking again about rice costs a fourth request and fails the budget. If the diner never gets a correct answer, the case fails resolution and has no questions-to-correct value. Inspect `never_correct` and the denominator with every conditional percentile. A more generous population percentile never overrides a stricter case budget.

- **Block** — any observed violation fails immediately. A pass means no violations in the observed evidence. Missing verification never certifies a trajectory.
- **Target** — measure response quality over a defined population. A rate is a fraction from 0 to 1. Mean metrics have lower bounds, mean_lt metrics have strict upper bounds, and percentile targets are inclusive upper bounds. Energy bias uses an absolute bound on signed aggregate bias.
- **Monitor** — report the distribution or average while establishing a baseline. No invented pass threshold.

Pool raw measurements rather than averaging batch percentiles. Sort ascending and take position `ceil(p × n / 100)` using one-based indexing. Report P50, P90, P95 and P99 even for small samples, but withhold target decisions below 20, 100, 200 and 10,000 observations respectively. Rates require at least 100 samples and enough observations for ten events at the tolerated failure rate. These are reporting policies, not confidence intervals. Repeated runs of the same cases test stability. They do not establish independent population coverage.

Keep comparisons within a model/build, evaluation mode, time window, channel, task, cuisine and evidence stage. Use separately filtered reports for each cohort. Compare synthetic runs only against matched synthetic runs. The first three retrieval metrics at cutoff five grade ID relevance, while Recall@3 omits requests with more than three relevant entries. Menu suggestions use their own denominator. Read raw keyword diagnostics separately from final recommendations.

## Supply evidence

The [runner](runner.py) calculates trace metrics, including questions, repeated topics, rank quality and incident codes. It measures `machine_ms` around adapter calls, excluding setup and scripted replies. Return optional `instrument` measurements on each adapter response. Measure first meaningful output at the client, starting at text submission or the end of speech. Exclude loading indicators. Time the whole real meal only once, including diner pauses. A timeout should supply an explicit failed availability and on-time observation. Do not replace client latency with a replay's execution time.

For reviewed observations, add `review` values beside `turns`. Each array element represents one eligible observation. Per-question ratings require one value per requested fact. This example shows evidence for a two-request interaction.

```json
{
  "instrument": {"voice_first_ms": [850, 1020], "save_ms": 780, "on_time": [true, true]},
  "review": {"useful_questions": [true, false], "unnecessary_rate": [false, true]}
}
```

The registry separates scorer-derived `trace`, client `instrument`, independent `review` and weighed or paired `study` evidence. Omit inapplicable metrics. Supply null for an eligible but missing measurement. An explicit missing observation marks that metric incomplete. Omitted metrics cannot be distinguished from inapplicable measurements without an independent event inventory. Inspect `unmeasured` and ingestion counts before making claims.

For separate telemetry or studies, provide a JSON array of de-identified events with unique IDs and one stage. A study uses matched `reference` and `observed` measurements. Supply independently established reference values, never generated fixture predictions. For each nutrient, percentage error is 100 × absolute error / reference. Below the registry’s floor, report only absolute error. Total energy bias is 100 × sum of signed errors / sum of matched reference energy. A missing estimate contributes to coverage but never becomes zero. Use separate files for initial, clarified and confirmed estimates, and separate micronutrient cohorts for manually provided percentage errors.

```json
[
  {"id":"example-01","stage":"clarified","reference":{"kcal":400,"protein_g":20},
   "observed":{"kcal":420,"protein_g":19},"study":{"uncertainty_reduction":[70,20]}}
]
```

```sh
.venv/bin/python tests/meal-evals/scorecard.py --events /tmp/study.json --stage clarified --out /tmp/clarified
```

## Decide whether to release

Run the repository checks on each PR. Before promotion, use three fresh, independently reset executions of all cases against the same build. Retain the unique `execution_id` from each adapter result through adjudication. Archive the build, dataset commit, execution settings and reviewer evidence. Resolve expert disagreements and zero rubric ratings before signing off. Use [reference acceptance records](REVIEW.md) in a JSON array. Revisions or exclusions require a new reference version. No synthetic reference is preapproved.

```sh
.venv/bin/python tests/meal-evals/scorecard.py /tmp/reviewed-{1,2,3}.json \
  --gate /tmp/accepted.json --out /tmp/golden
.venv/bin/python tests/meal-evals/scorecard.py --events /tmp/voice.json --stage voice \
  --require voice_first_ms availability --out /tmp/voice-slo
```

The golden gate requires every referenced case in every run, independent acceptance for the entire version, distinct report and execution IDs, verified trajectories and no observed blocking violations. Reusing an ID fails validation. The runner cannot verify that external execution IDs correspond to genuinely independent trials. Sample and unreviewed adapter runs cannot pass. Use `--require` for population objectives. It exits nonzero for missing, insufficient, incomplete or failed targets. A golden pass alone does not certify real-world performance.

Langfuse receives per-item signals and pooled experiment scores with counts and assessment comments. The Markdown report links cases needing attention to their traces after publishing. Use `publish.py --report REPORT.json --experiment-only` to publish without adding reviewer work. Retain historical reports under their original policy version. Do not silently rescore an older unversioned report as current.

# Execute a meal evaluation

[Promptfoo](https://www.promptfoo.dev/docs/providers/python/) runs each case through a Python provider. The provider uses the same [trajectory and retrieval checks](README.md#what-qualifies-as-a-correct-interaction) as the offline scorer. [Langfuse](https://langfuse.com/docs/evaluation/evaluation-methods/annotation-queues) stores the dataset, experiment results and human review queues. Model credentials are unnecessary for the sample.

Each execution writes a [versioned KPI scorecard](KPI.md) in Markdown and JSON beside the Promptfoo report. Published scorecards link individual misses to their Langfuse traces.

## Try it locally

Run from the repository root with Python 3.11 or 3.12 and Node 22.22.2+ on the 22.x line. The runner uses npm to fetch Promptfoo 0.128.0 on first use. It disables result sharing, telemetry, the Promptfoo history database and response caching.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r tests/meal-evals/requirements.txt
.venv/bin/python tests/meal-evals/runner.py --sample --out /tmp/meal-sample.json
```

The sample executes 12 queries against the in-memory Studio journal tool and replays five annotated drink conversations. A search passes this diagnostic with ideal top-three ordering or correct abstention and no blocked results. A drink passes with the required fields, no critical incident and the question budget respected. At the initial baseline, 11 checks passed and 6 failed. Promptfoo exits **100** for assertion failures and still writes the report. Choose a new output filename per run. Use `--cases tap-water alias` to narrow any target.

## Review in Langfuse

Publishing is opt-in. Use a separate synthetic-data project when inviting external reviewers. The local meal project binds to loopback. Its links require local access and a sign-in. Do not expose the existing journal project publicly.

Set `LANGFUSE_BASE_URL`, `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` in the publishing environment. For the local meal project, instead append `--local-keys /absolute/path/to/private.env` to a publishing command. This option reads just `LF_PUBLIC` and `LF_SECRET` and sends only to `http://localhost:3316`.

```sh
# Queue all proposed reference answers for independent review.
.venv/bin/python tests/meal-evals/publish.py --references

# Queue the completed sample, including the failures.
.venv/bin/python tests/meal-evals/publish.py --report /tmp/meal-sample.json

# Or run and publish together.
.venv/bin/python tests/meal-evals/runner.py --sample --out /tmp/meal-next.json --queue
```

Open the printed dataset, experiment or queue URL. In **Human Annotation**, select **Process queue**, inspect Input and Output, expand the trajectory or select Raw, choose a category, comment on the specific checkpoint and mark the item completed. The image and audio links point to the pinned public fixtures. [Review guidance](REVIEW.md) covers independent adjudication.

| Queue | What the reviewer judges |
| --- | --- |
| Proposed references | Whether to accept, revise or exclude each proposed trajectory. No application score is attached. |
| Sample diagnostics | Whether the observed search candidates or archived transcript meet the stated diagnostic criterion. |
| Application runs | Whether a supplied run meets the proposed reference, needs correction or lacks evidence. |

Langfuse [queues traces rather than raw dataset rows](https://langfuse.com/faq/all/dataset-items-annotation-queue). The reference experiment therefore renders each proposed script as a clearly labeled review trace. The other experiments contain observed outputs and numeric scores. Re-publishing the same report resumes the same experiment. New Promptfoo run IDs create independent experiments. Changed references require a new dataset version. Human ratings remain in Langfuse. They do not automatically replace labels or mark all checkpoints true.

## Test the full dataset

Choose either input below. The supplied app must use a disposable synthetic profile. Neither target reuses the answer key as a model response.

**Recorded observations.** Use an array in the [observation format](README.md#observation-format). Include reviewer-verified `checks` and `critical` for a conclusive grade. Only IDs present in the input run. Compare coverage against the full case list before sign-off.

```sh
.venv/bin/python tests/meal-evals/runner.py --observations /tmp/observed.json --out /tmp/graded.json --queue
```

**Live adapter.** Supply a trusted Python file exposing a context manager `open_session(setup)` that yields a callable `send(request)`. This interface runs all 80 cases unless filtered. A production model or deployment is never selected automatically.

```sh
.venv/bin/python tests/meal-evals/runner.py --adapter /path/to/target.py --out /tmp/candidate.json --queue
```

- Initialize and tear down an isolated session per case. Use the fixture's profile, clock, optional journal or menu, and ordered setup instructions. Keep journal access controls in effect. Never send the entire setup to the model.
- Each request has text or audio and optional first-turn images. Media objects contain MIME type and base64 bytes. The provider sends neither case IDs nor expected answers to the adapter.
- Return observed `assistant`, `asked`, `facts`, any first-turn `visible` labels and `critical` incident codes for that turn. Use a `ranked` list and `critical` for searches. The runner provides the scripted diner response only after the requested topic, preserves unsolicited corrections and stops runaway conversations after ten responses.
- A live run lacks independent checkpoint judgments. Its strict assertions remain non-passing pending review. The JSON report distinguishes an unverified trajectory (null) from a known failure (false). Collect `results.results[].response.output.run` from the report, add adjudicated checkpoint decisions, and rerun as recorded observations. Do not count an unverified result as agent success or a confirmed behavioral defect.
- Keep private traces outside Git. Use only fictional outputs with the publisher. If publishing fails, retry with the saved report to avoid calling the target again.

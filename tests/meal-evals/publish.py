"""Publish synthetic meal experiments and enqueue their traces for expert review."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import time

from langfuse import Evaluation, Langfuse
from langfuse.api import AnnotationQueueObjectType, ConfigCategory, ScoreConfigDataType

from evaluate import CASES, JOURNAL, read
from kpis import VERSION
from scorecard import from_reports, load_report, save

DATASET = "Chow Chow meal journeys v1"
ASSETS = read("assets.json")
RAW = "https://raw.githubusercontent.com/chowchowlabs/chow-chow/00c9ebe9b6819272e6f377d044e2da97c03fa7d4/"
SINCE = datetime(2026, 1, 1, tzinfo=timezone.utc)


def pages(list_page, *args):
    page = 1
    while True:
        response = list_page(*args, page=page, limit=50)
        yield from response.data
        if page >= response.meta.total_pages:
            return
        page += 1


def materialize(case):
    """Keep the visible query separate from the reviewer-only script and evidence."""
    inputs = {"user": case["prompt"]}
    for kind in ("images", "audio"):
        if kind in case:
            inputs[kind] = [RAW + ASSETS[k] for k in case[kind]]
    if case.get("pool") == "library":
        inputs["menu"] = read("library.json")
    script = []
    user = case["prompt"]
    followup = iter(case.get("followup", []))
    for step in case["trajectory"]:
        script.append({"diner": user, "example": step["reply"], "verify": step["check"]})
        user = (" ".join(case["answers"][q] for q in step["ask"])
                if step.get("ask") else next(followup, None))
    expected = {"trajectory": script, "review": case["review"]}
    for key in ("context", "expect", "visible", "budget", "priority", "relevance", "blocked"):
        if key in case:
            expected[key] = case[key]
    if case.get("pool") == "journal":
        expected["fixture_before_setup"] = JOURNAL
    return inputs, expected


def sync_dataset(lf):
    if not any(d.name == DATASET for d in pages(lf.api.datasets.list)):
        lf.create_dataset(name=DATASET, description="Synthetic development cases. Proposed references awaiting expert review.")
    dataset = lf.get_dataset(DATASET)
    existing = {item.id: item for item in dataset.items}
    result = {}
    for key, case in CASES.items():
        inputs, expected = materialize(case)
        item_id = "chow-v1-" + key
        item = existing.get(item_id)
        if item is None:
            item = lf.create_dataset_item(dataset_name=DATASET, id=item_id, input=inputs,
                expected_output=expected, metadata={"case_id": key, "group": case["group"]})
        elif (item.input, item.expected_output) != (inputs, expected):
            raise ValueError(f"Reference differs for {key}. Version the dataset instead of overwriting reviews.")
        result[key] = item
    return result


def queue(lf, mode):
    reference = mode == "reference"
    if reference:
        labels = ["Accept", "Revise", "Exclude"]
        name = "Chow Chow v1 - proposed references"
        instruction = "Judge the proposed answer and each checkpoint. Explain revisions or exclusions in a comment."
    else:
        labels = ["Meets criterion", "Needs correction", "Insufficient evidence"]
        name = "Chow Chow v1 - " + ("sample diagnostics" if mode == "sample" else "application runs")
        instruction = "Inspect the observed output against the reference. Cite the first discrepancy in a comment."
    service = lf.api.annotation_queues
    for existing in pages(service.list_queues):
        if existing.name == name:
            return existing
    configs = {s.name: s for s in pages(lf.api.score_configs.get) if not s.is_archived}
    score_name = "Chow reference v1" if reference else "Chow observation v1"
    config = configs.get(score_name) or lf.api.score_configs.create(
        name=score_name, description=instruction, data_type=ScoreConfigDataType.CATEGORICAL,
        categories=[ConfigCategory(label=label, value=i) for i, label in enumerate(labels)])
    return service.create_queue(name=name, description=instruction, score_config_ids=[config.id])


def recorded(lf, experiment_id):
    records = {}
    cursor = None
    while True:
        result = lf.api.experiments.list_items(from_start_time=SINCE, experiment_id=experiment_id,
                                               cursor=cursor, limit=50)
        for row in result.data:
            records[row.experiment_item_id] = row.trace_id
        cursor = result.meta.cursor
        if not cursor:
            return records


def publish(lf, report=None, *, enqueue=True):
    if report:
        mode, outputs, name = load_report(report)
        card = from_reports([report])
    else:
        mode, outputs, name = "reference", dict.fromkeys(CASES), "Proposed answers v1"
    project, = lf.api.projects.get().data
    items = sync_dataset(lf)
    review = queue(lf, mode) if enqueue else None
    experiment_id = hashlib.sha256(f"{project.id}:{DATASET}:{mode}:{name}".encode()).hexdigest()[:32]
    by_id = {items[key].id: key for key in outputs}
    traces = recorded(lf, experiment_id)
    missing = [items[key] for key in outputs if items[key].id not in traces]

    def task(*, item, **kwargs):
        key = by_id[item.id]
        if mode == "reference":
            return {"case": key, "source": "Proposed answer for review only", **item.expected_output}
        observation = outputs[key]
        return {"case": key, "source": mode, "observed": observation["run"],
                "criterion": observation["criterion"], "reference": item.expected_output,
                "contract": observation["contract"], "signals": observation["signals"]}

    def scores(*, output, **kwargs):
        data = outputs[output["case"]]
        values = {"diagnostic_pass" if mode == "sample" else "verified_pass": data["passed"]}
        values.update({k: v for k, v in data["metrics"].items() if type(v) in (int, float, bool)})
        values.update({"kpi." + k: v for k, v in data["signals"].items() if type(v) in (int, float, bool)})
        return [Evaluation(name=k, value=float(v)) for k, v in values.items()]

    def run_scores(**kwargs):
        return [Evaluation(name=f"{key}.p{stat}" if stat.isdigit() else f"{key}.{stat}",
                           value=float(value), comment=f"n={metric['n']} · {metric['status'][stat]}")
                for key, metric in card["metrics"].items()
                for stat, value in metric["values"].items() if value is not None]

    if missing:
        result = lf.run_experiment(name=DATASET, run_name=f"{mode} - {name}", data=missing,
            experiment_id=experiment_id, task=task, evaluators=[] if mode == "reference" else [scores],
            run_evaluators=[run_scores] if report else [], metadata={"kpi_version": VERSION} if report else {},
            max_concurrency=4)
        if len(result.item_results) != len(missing):
            raise RuntimeError("Incomplete Langfuse experiment. Check server and retry.")
        for _ in range(45):
            traces = recorded(lf, experiment_id)
            if by_id.keys() <= traces.keys():
                break
            time.sleep(2)
        else:
            raise RuntimeError(f"Waiting for ingestion of {len(by_id.keys() - traces.keys())} items. Retry later.")

    if review:
        service = lf.api.annotation_queues
        queued = {i.object_id for i in pages(service.list_queue_items, review.id)}
        for item_id in by_id:
            trace = traces[item_id]
            if trace not in queued:
                service.create_queue_item(review.id, object_id=trace, object_type=AnnotationQueueObjectType.TRACE)
        after = {i.object_id for i in pages(service.list_queue_items, review.id)}
        if not {traces[k] for k in by_id} <= after:
            raise RuntimeError("Some traces did not reach the review queue")
    root = os.environ["LANGFUSE_BASE_URL"].rstrip("/") + "/project/" + project.id
    if report:
        links = {key: f"{root}/traces/{traces[item_id]}" for item_id, key in by_id.items()}
        save(card, report, links)
    if review:
        print(f"{len(by_id)} {mode} items verified in {review.name} ({len(after)} total)")
        print(f"{root}/annotation-queues/{review.id}")
    print(f"{root}/datasets/{next(iter(items.values())).dataset_id}")
    print(f"{root}/experiments/results?baseline={experiment_id}")


def configure(local_keys):
    if local_keys:
        # The meal logger's private Compose env file also contains unrelated secrets.
        # Read only the two project keys and bind them to the local instance.
        names = {"LF_PUBLIC": "LANGFUSE_PUBLIC_KEY", "LF_SECRET": "LANGFUSE_SECRET_KEY"}
        keys = {}
        with local_keys.open() as source:
            for line in source:
                name, _, value = line.partition("=")
                if name in names:
                    keys[names[name]] = value.strip().strip("'\"")
        if len(keys) != 2 or not all(keys.values()):
            raise ValueError("Local file must supply LF_PUBLIC and LF_SECRET")
        os.environ.update(keys, LANGFUSE_BASE_URL="http://localhost:3316")
    for key in ("LANGFUSE_BASE_URL", "LANGFUSE_PUBLIC_KEY", "LANGFUSE_SECRET_KEY"):
        if not os.environ.get(key):
            raise ValueError(f"Set {key} explicitly before publishing")


def send(report, local_keys, *, enqueue=True):
    configure(local_keys)
    publish(Langfuse(), report, enqueue=enqueue)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--references", action="store_true")
    source.add_argument("--report", type=Path)
    parser.add_argument("--local-keys", type=Path, help="Private local meal project env file")
    parser.add_argument("--experiment-only", action="store_true", help="Publish scores without queue items")
    args = parser.parse_args()
    if args.references and args.experiment_only:
        parser.error("--experiment-only needs --report")
    send(args.report, args.local_keys, enqueue=not args.experiment_only)

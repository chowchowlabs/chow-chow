"""Run Studio against local Ollama in a disposable test journal. Text questions only."""

import json
import os
from unittest.mock import patch

import requests
from flask import Response, abort, send_from_directory
from food_graph_benchmark import fixture

from companion import food_graph, gemini
from companion.studio import ROOT
from companion.web import app


def ask(system, message, schema=None):
    payload = dict(
        model=os.getenv("CHOW_TEST_MODEL", "qwen3.8:27b"),
        think=False,
        stream=False,
        messages=[
            {"role": "system", "content": system},
            {"role": "user", "content": json.dumps(message)},
        ],
        options={"num_ctx": 4096, "temperature": 0, "num_predict": 240},
    )
    if schema:
        payload["format"] = schema
    res = requests.post("http://127.0.0.1:11434/api/chat", json=payload, timeout=120)
    res.raise_for_status()
    text = res.json()["message"]["content"].strip()
    return json.loads(text) if schema else text


def catalog_choice(instructions, parts, schema):
    return ask(
        instructions,
        parts,
        {
            "type": "object",
            "properties": {
                "status": {
                    "type": "string",
                    "enum": ["matched", "ambiguous", "no_match"],
                },
                "indices": {"type": "array", "items": {"type": "integer"}},
            },
            "required": ["status", "indices"],
        },
    )


def local_response(operation, payload):
    if operation == "food-database":
        return food_graph.supplement(gemini.food_database(payload), payload)
    if operation != "text":
        abort(400)
    contents = payload["contents"]
    current = contents[-1]["parts"][0]
    # Keep this fixture limited to read-only model operations.
    if "functionResponse" in current:
        prompt = (
            food_graph.instructions()
            + """
        Answer the latest food question in two concise sentences. The tool already ran.
        Distinguish observed alternatives from your own cooking suggestions.
        Honor any dietary constraints. For comparisons label proposed matches."""
        )
        part = {"text": ask(prompt, contents[-7:])}
    else:
        if not any(
            f["name"] == "explore_food"
            for f in payload["tools"][0]["functionDeclarations"]
        ):
            abort(503)
        fields = {
            k: {"type": "string", "description": v}
            for k, v in food_graph.FIELDS.items()
        }
        fields["intent"]["enum"] = [*food_graph.INTENTS, "catalog"]
        args = ask(
            """Route the latest question. Use catalog for nutrition or portion lookup,
            identify for meaning, replace for swaps, pair for co-use, compare for two foods
            and one nutrient. Use prior questions for follow-ups. Lowercase singular food
            and dish names, preserving preparation and language. Use a single dish word
            such as taco only if given. Leave unused fields empty.""",
            contents[-5:],
            {
                "type": "object",
                "properties": fields,
                "required": list(fields),
                "additionalProperties": False,
            },
        )
        if args["intent"] == "catalog":
            call = {
                "name": "ask_food_database",
                "args": {
                    "food": args["food"],
                    "keyword": args["food"],
                    "amount": "100 g",
                },
            }
        else:
            call = {
                "name": "explore_food",
                "args": {k: v for k, v in args.items() if v},
            }
        part = {"functionCall": call}
    packet = {
        "candidates": [
            {"finishReason": "STOP", "content": {"role": "model", "parts": [part]}}
        ]
    }
    return Response(json.dumps(packet) + "\n", mimetype="application/x-ndjson")


def assets(name="index.html"):
    return send_from_directory(ROOT / "web/patient/studio", name)


if __name__ == "__main__":
    for key in ("GEMINI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"):
        os.environ.pop(key, None)
    fixture()
    # Development assets are normally copied to studio/public by the Docker build.
    with (
        patch.object(gemini, "cancellable_response", local_response),
        patch.object(gemini, "structured_result", catalog_choice),
        patch.dict(app.view_functions, {"studio.assets": assets}),
    ):
        app.run(host="127.0.0.1", port=8893, debug=False)

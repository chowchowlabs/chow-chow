import os
from datetime import datetime, timezone
from uuid import UUID

import requests
from flask import abort


def service(path, params=None):
    try:
        r = requests.get(
            os.environ["FOOD_DATABASE_URL"].rstrip("/") + "/api/v1/" + path,
            params=params,
            headers={"Authorization": "Bearer " + os.environ["FOOD_READ_TOKEN"]}
            if os.getenv("FOOD_READ_TOKEN")
            else {},
            timeout=(4, 32),
            allow_redirects=False,
        )
        if r.status_code == 404:
            abort(404, "Food match no longer available.")
        r.raise_for_status()
        return r.json()
    except requests.RequestException:
        abort(
            503, "Food lookup is unavailable. You can still save without a food match."
        )


def get(path, params=None):
    return service("foods" + path, params)


def search(query):
    return [
        {k: row[k] for k in ("id", "name", "category", "revision")}
        for row in get("", {"q": query})["items"][:10]
    ]


def snapshot(identity, grams):
    detail = get("/" + str(identity))
    food = detail["food"]
    nutrients = []
    for row in detail["nutrients_per_100_g"]:
        if (
            row["nutrient_id"] in ("1003", "1004", "1005", "1008", "1079")
            and row["amount"] is not None
            and str(row["fdc_id"]) == str(detail["selected_fdc"])
        ):
            nutrients.append(
                {
                    "name": row["name"],
                    "unit": row["unit"],
                    "per_100g": row["amount"],
                    "portion_amount": round(float(row["amount"]) * grams / 100, 3)
                    if grams
                    else None,
                }
            )
    return {
        "id": food["id"],
        "name": food["name"],
        "revision": food["revision"],
        "fdc": detail["selected_fdc"],
        "grams": grams,
        "nutrients": nutrients,
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
    }


def ask_companion(body):
    question = body.get("question")
    conversation = body.get("conversation", "")
    action = body.get("action")
    if action is not None and (action not in ("find_similar_foods", "match_nutrition") or "question" in body):
        abort(400, "Choose one food action or enter a question.")
    if action is None and (not isinstance(question, str) or not 0 < len(question.strip()) <= 1500):
        abort(400, "Enter a food question of up to 1,500 characters.")
    if not isinstance(conversation, str) or len(conversation) > 64000:
        abort(400, "Invalid food conversation.")
    try:
        identity = str(UUID(str(body.get("food_id"))))
    except ValueError:
        abort(400, "Select a catalog food.")
    payload = {"food_id": identity}
    if action:
        payload["action"] = action
    else:
        payload["question"] = question.strip()
    if conversation:
        payload["conversation"] = conversation
    token = os.getenv("FOOD_COMPANION_TOKEN")
    if not token:
        abort(503, "Food Companion is unavailable.")
    try:
        response = requests.post(
            os.environ["FOOD_DATABASE_URL"].rstrip("/") + "/api/v1/companion",
            json=payload, headers={"Authorization": "Bearer " + token},
            timeout=(4, 155), allow_redirects=False,
        )
        if response.status_code in (400, 404, 409, 422):
            return {"error": "Food Companion could not use this record or conversation."}, response.status_code
        response.raise_for_status()
        return response.json()
    except requests.RequestException:
        abort(503, "Food Companion is unavailable. Try again.")

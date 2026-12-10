"""Run one cancellable, read-only Gemini operation with its own network connections."""
import json
import sys

from werkzeug.exceptions import HTTPException

from . import gemini


def main(operation):
    data = json.load(sys.stdin)
    if operation == "text":
        with gemini.post(f"models/{gemini.TEXT}:streamGenerateContent?alt=sse", data, stream=True) as reply:
            for line in reply.iter_lines(chunk_size=256):
                if line.startswith(b"data:"):
                    sys.stdout.buffer.write(line[5:].strip() + b"\n")
                    sys.stdout.buffer.flush()
    else:
        specialist = {"analyze": gemini.analyze, "food-database": gemini.food_database}[operation]
        print(json.dumps(specialist(data)), flush=True)


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except HTTPException as exc:
        print(json.dumps({"error": exc.description}), flush=True)

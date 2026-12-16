#!/bin/sh
# A new snapshot is mandatory. Never reuse a mounted graph as output.
set -eu
: "${ARCHIVE:?Path to the read-only base graph}"
: "${RELEASE:?Path to the frozen recipe release}"
: "${SOURCES:?Path to the study, product and reference files}"
: "${ALIASES:?Path to the multilingual taxonomy snapshot}"
: "${1:?Output folder for the new snapshot}"
here=$(cd "$(dirname "$0")" && pwd)
python -u "$here/interpret.py" "$1" "$ARCHIVE" "$RELEASE" "$SOURCES" "$ALIASES"
if [ -n "${REVIEWS:-}" ]; then cp "$REVIEWS" "$1/reviews.jsonl"; fi
python -u "$here/stage.py" "$1" wang references products taxonomy discovery off resolution derive publish
python "$here/verify.py" "$1"

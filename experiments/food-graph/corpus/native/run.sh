#!/bin/sh
set -eu
: "${FOOD_GRAPH_DIR:?Set FOOD_GRAPH_DIR to the full local graph directory}"
graph=$(cd "$FOOD_GRAPH_DIR" && pwd)/food.lbug
test -f "$graph" || { echo "Missing $graph" >&2; exit 1; }
docker build -t chow-food-explorer:local "$(dirname "$0")"
exec docker run -d --rm --name chow-food-graph-native \
  -p 127.0.0.1:18795:8000 \
  --mount "type=bind,source=$graph,target=/database/food.lbug,readonly" \
  -e LBUG_FILE=food.lbug -e MODE=READ_ONLY -e LBUG_BUFFER_POOL_SIZE=1073741824 \
  -e LBUG_QUERY_SIZE_LIMIT=500 -e LBUG_QUERY_TIMEOUT=15000 \
  chow-food-explorer:local

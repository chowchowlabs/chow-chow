#!/bin/sh
set -eu
: "${FOOD_GRAPH_DIR:?Set FOOD_GRAPH_DIR to the full local graph directory}"
graph=$(cd "$FOOD_GRAPH_DIR" && pwd)/food.lbug
test -f "$graph" || { echo "Missing $graph" >&2; exit 1; }
case "${FOOD_GRAPH_VIEW:-archive}" in
  archive) port=18795; name=chow-food-graph-native ;;
  knowledge) port=18797; name=chow-food-graph-knowledge ;;
  *) echo "Unknown viewer" >&2; exit 1 ;;
esac
docker build -t "$name:local" "$(dirname "$0")"
exec docker run -d --rm --name "$name" \
  -p "127.0.0.1:$port:8000" \
  --mount "type=bind,source=$graph,target=/database/food.lbug,readonly" \
  -e LBUG_FILE=food.lbug -e MODE=READ_ONLY -e LBUG_BUFFER_POOL_SIZE=1073741824 \
  -e LBUG_QUERY_SIZE_LIMIT=500 -e LBUG_QUERY_TIMEOUT=15000 \
  "$name:local"

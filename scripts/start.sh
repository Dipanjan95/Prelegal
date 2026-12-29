#!/usr/bin/env bash
# Builds and starts Prelegal, replacing the copy that is running, if any.
# Set PRELEGAL_PORT to use a port other than 8000.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export PRELEGAL_PORT="${PRELEGAL_PORT:-8000}"

docker compose down

if (exec 3<>"/dev/tcp/localhost/$PRELEGAL_PORT") 2>/dev/null; then
  echo "Port $PRELEGAL_PORT is in use by another program." >&2
  echo "Stop that program, or set PRELEGAL_PORT to a different port." >&2
  exit 1
fi

if ! docker compose up --build --detach --wait --wait-timeout 60; then
  docker compose logs --tail 50 >&2
  echo "Prelegal did not start." >&2
  exit 1
fi

echo "Prelegal is running at http://localhost:$PRELEGAL_PORT"

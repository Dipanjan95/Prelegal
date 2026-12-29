#!/usr/bin/env bash
# Stops Prelegal and deletes its container, including the database.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

docker compose down
echo "Prelegal is stopped."

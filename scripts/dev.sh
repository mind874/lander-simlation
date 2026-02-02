#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

BACKEND_CMD="cd \"$ROOT_DIR/backend\" && if [ -d .venv ]; then source .venv/bin/activate; fi; uvicorn app.main:create_app --factory --reload"
FRONTEND_CMD="cd \"$ROOT_DIR/apps/desktop\" && npm run dev"

if [ -z "${VITE_PORT:-}" ]; then
  if command -v lsof >/dev/null 2>&1; then
    PORT=5173
    while lsof -iTCP:"$PORT" -sTCP:LISTEN -t >/dev/null 2>&1; do
      PORT=$((PORT + 1))
    done
    export VITE_PORT="$PORT"
  else
    export VITE_PORT=5173
  fi
fi
echo "Using Vite port ${VITE_PORT}"

cleanup() {
  kill 0
}
trap cleanup INT TERM EXIT

echo "Starting backend..."
bash -lc "$BACKEND_CMD" &

sleep 1

echo "Starting desktop..."
bash -lc "$FRONTEND_CMD" &

wait

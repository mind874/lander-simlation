#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

ensure_backend() {
  echo "Setting up backend…"
  cd "$ROOT_DIR/backend"
  if [ ! -d .venv ]; then
    python3 -m venv .venv
  fi
  # shellcheck disable=SC1091
  source .venv/bin/activate
  pip install -e .
}

ensure_frontend() {
  echo "Setting up desktop…"
  cd "$ROOT_DIR/apps/desktop"
  if [ ! -d node_modules ]; then
    npm install
  fi
}

ensure_backend
ensure_frontend

cd "$ROOT_DIR"
./run.sh

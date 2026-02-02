#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
DESKTOP_DIR="$ROOT_DIR/apps/desktop"

ensure_backend() {
  if ! command -v python3 >/dev/null 2>&1; then
    echo "python3 not found. Install Python 3.10+ and retry."
    exit 1
  fi
  cd "$BACKEND_DIR"
  if [ ! -d .venv ]; then
    echo "Creating backend venv..."
    python3 -m venv .venv
  fi
  # shellcheck disable=SC1091
  source .venv/bin/activate
  if ! python -c "import app" >/dev/null 2>&1; then
    echo "Installing backend dependencies..."
    pip install -e .
  fi
}

ensure_frontend() {
  cd "$DESKTOP_DIR"
  if [ ! -d node_modules ]; then
    echo "Installing desktop dependencies..."
    npm install
  fi
}

pick_port() {
  local port="${1:-5173}"
  if command -v lsof >/dev/null 2>&1; then
    while lsof -iTCP:"$port" -sTCP:LISTEN -t >/dev/null 2>&1; do
      port=$((port + 1))
    done
  else
    while nc -z 127.0.0.1 "$port" >/dev/null 2>&1; do
      port=$((port + 1))
    done
  fi
  echo "$port"
}

ensure_backend
ensure_frontend

export VITE_PORT="${VITE_PORT:-$(pick_port 5173)}"
echo "Using Vite port $VITE_PORT"

cd "$DESKTOP_DIR"
npm run dev

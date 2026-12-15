#!/usr/bin/env bash
# Starts the backend (FastAPI, port 8000) and frontend (Vite, port 5173) together.
# Press Ctrl+C to stop both.

set -e

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"

# ---- First-time setup (skipped if already done) ----
VENV_PY="$BACKEND/.venv/bin/python"

# Rebuild the virtualenv if it's missing or can't run uvicorn
# (e.g. the project folder was moved, which breaks the venv's script paths).
if [ ! -x "$VENV_PY" ] || ! "$VENV_PY" -c "import uvicorn, fastapi" 2>/dev/null; then
  echo "Setting up backend virtualenv..."
  rm -rf "$BACKEND/.venv"
  python3 -m venv "$BACKEND/.venv"
  "$VENV_PY" -m pip install -r "$BACKEND/requirements.txt"
fi

if [ ! -f "$ROOT/.env" ] && [ -f "$ROOT/.env.example" ]; then
  echo "Creating .env from .env.example..."
  cp "$ROOT/.env.example" "$ROOT/.env"
fi

if [ ! -d "$FRONTEND/node_modules" ]; then
  echo "Installing frontend dependencies..."
  (cd "$FRONTEND" && npm install)
fi

# ---- Run both servers ----
PIDS=()

cleanup() {
  echo
  echo "Stopping servers..."
  for pid in "${PIDS[@]}"; do
    kill "$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

echo "Starting backend on http://localhost:8000 ..."
(cd "$BACKEND" && exec "$VENV_PY" -m uvicorn app.main:app --reload --port 8000) &
PIDS+=($!)

echo "Starting frontend on http://localhost:5173 ..."
(cd "$FRONTEND" && exec npm run dev) &
PIDS+=($!)

echo
echo "Site:  http://localhost:5173"
echo "Admin: http://localhost:5173/admin"
echo "Press Ctrl+C to stop both."
echo

wait

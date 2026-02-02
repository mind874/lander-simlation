# Lander Sizing + Flight Simulation (Desktop)

Monorepo scaffold for the Electron (React/TypeScript) desktop UI and a local Python (FastAPI) compute engine.

## Structure
- `apps/desktop` – Electron + React renderer and main process.
- `backend` – FastAPI service for sizing + simulation.
- `shared` – Shared schemas / sample project files.

## Quick start (dev)

### Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -e .
uvicorn app.main:create_app --factory --reload
```

### Desktop UI
```bash
cd apps/desktop
npm install
npm run dev
```

The Electron app expects the backend at `http://127.0.0.1:8000`.

## Notes
- The renderer loads the sample project from `shared/sample_project.json`.
- Set `VITE_BACKEND_URL` if the backend runs on a different port.
- Fonts are bundled locally in `apps/desktop/src/assets/fonts`.
- Theory & physics notes live in `docs/THEORY.md`.

## Run both (macOS/Linux)
```bash
./scripts/dev.sh
```

The script will use `backend/.venv` if it exists; otherwise ensure `uvicorn` is on your PATH.

## One command (setup + run)
```bash
./run.sh
```

## One command (first-time setup + run)
```bash
./scripts/first-run.sh
```

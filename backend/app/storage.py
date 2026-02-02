from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_DATA_DIR = BASE_DIR / "data"

DEFAULT_TABLES: dict[str, dict[str, Any]] = {
    "materials": {
        "version": 1,
        "rows": [
            {
                "name": "AL 5052",
                "density_kg_m3": 2730.0,
                "yield_strength_psi": 30000.0,
                "ultimate_strength_psi": 22000.0
            }
        ]
    },
    "gases": {
        "version": 1,
        "rows": [
            {
                "name": "Nitrogen",
                "gas_constant_j_kg_k": 296.7,
                "gamma": 1.4,
                "jt_r_per_psi": 0.0263
            },
            {
                "name": "Helium",
                "gas_constant_j_kg_k": 2079.0,
                "gamma": 1.68,
                "jt_r_per_psi": -0.0074
            },
            {
                "name": "Argon",
                "gas_constant_j_kg_k": 208.1,
                "gamma": 1.66,
                "jt_r_per_psi": 0.03599
            },
            {
                "name": "Air",
                "gas_constant_j_kg_k": 287.0,
                "gamma": 1.4,
                "jt_r_per_psi": 0.02482
            }
        ]
    }
}


def _resolve_data_dir() -> Path:
    env_dir = os.getenv("LANDER_DATA_DIR")
    if env_dir:
        return Path(env_dir)
    return DEFAULT_DATA_DIR


def load_table(name: str) -> dict[str, Any]:
    data_dir = _resolve_data_dir()
    data_dir.mkdir(exist_ok=True, parents=True)
    path = data_dir / f"{name}.json"
    if not path.exists():
        default = DEFAULT_TABLES.get(name, {"version": 1, "rows": []})
        path.write_text(json.dumps(default, indent=2))
        return default
    return json.loads(path.read_text())


def save_table(name: str, payload: dict[str, Any]) -> None:
    data_dir = _resolve_data_dir()
    data_dir.mkdir(exist_ok=True, parents=True)
    path = data_dir / f"{name}.json"
    path.write_text(json.dumps(payload, indent=2))

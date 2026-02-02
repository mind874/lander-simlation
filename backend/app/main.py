from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .schemas import SizingRequest, SizingResponse, SimulationRequest, SimulationResponse
from .compute import compute_sizing
from .sim import run_simulation
from .storage import load_table, save_table


def create_app() -> FastAPI:
    app = FastAPI(title="Lander Local Compute", version="0.1.0")

    desktop_mode = os.getenv("LANDER_DESKTOP") == "1"
    cors_kwargs: dict = {
        "allow_methods": ["*"],
        "allow_headers": ["*"]
    }
    if desktop_mode:
        cors_kwargs["allow_origins"] = ["*"]
        cors_kwargs["allow_credentials"] = False
    else:
        cors_kwargs["allow_origins"] = [
            "http://localhost:5173",
            "http://127.0.0.1:5173"
        ]
        cors_kwargs["allow_credentials"] = True

    app.add_middleware(
        CORSMiddleware,
        **cors_kwargs
    )

    @app.get("/health")
    def health() -> dict:
        return {"status": "ok"}

    @app.post("/compute/sizing", response_model=SizingResponse)
    def sizing(payload: SizingRequest) -> SizingResponse:
        return compute_sizing(payload)

    @app.post("/simulate", response_model=SimulationResponse)
    def simulate(payload: SimulationRequest) -> SimulationResponse:
        return run_simulation(payload)

    @app.get("/tables/materials")
    def get_materials() -> dict:
        return load_table("materials")

    @app.post("/tables/materials")
    def post_materials(payload: dict) -> dict:
        save_table("materials", payload)
        return payload

    @app.get("/tables/gases")
    def get_gases() -> dict:
        return load_table("gases")

    @app.post("/tables/gases")
    def post_gases(payload: dict) -> dict:
        save_table("gases", payload)
        return payload

    return app


app = create_app()

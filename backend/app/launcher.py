from __future__ import annotations

import os

import uvicorn

from .main import create_app


def main() -> None:
    port = int(os.getenv("LANDER_BACKEND_PORT", "8000"))
    host = os.getenv("LANDER_BACKEND_HOST", "127.0.0.1")
    log_level = os.getenv("LANDER_BACKEND_LOG", "warning")
    app = create_app()
    uvicorn.run(app, host=host, port=port, log_level=log_level)


if __name__ == "__main__":
    main()

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.api import chat, health
from app.config import Settings
from app.database import create_database
from app.definitions import load_definitions


def create_app(settings: Settings | None = None) -> FastAPI:
    """Creates the app: the API under /api, and the built frontend elsewhere."""
    settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        create_database(settings.database_path)
        yield

    app = FastAPI(
        title="Prelegal",
        lifespan=lifespan,
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )
    app.state.settings = settings
    app.state.definitions = load_definitions(settings.documents_dir)
    app.include_router(health.router, prefix="/api")
    app.include_router(chat.router, prefix="/api")
    # This matches every path, so it has to come after the API.
    app.mount("/", StaticFiles(directory=settings.static_dir, html=True))
    return app

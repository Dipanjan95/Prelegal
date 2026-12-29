from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from app.api import auth, chat, documents, health
from app.config import Settings
from app.database import create_database
from app.definitions import load_definitions
from app.security import FailedSignIns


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
    app.state.failed_sign_ins = FailedSignIns()
    app.state.definitions = load_definitions(settings.documents_dir)
    app.include_router(health.router, prefix="/api")
    app.include_router(auth.router, prefix="/api")
    app.include_router(chat.router, prefix="/api")
    app.include_router(documents.router, prefix="/api")
    app.add_exception_handler(RequestValidationError, explain_invalid_request)
    # This matches every path, so it has to come after the API.
    app.mount("/", StaticFiles(directory=settings.static_dir, html=True))
    return app


async def explain_invalid_request(request: Request, error: RequestValidationError) -> Response:
    """FastAPI's message about an invalid request repeats it, with any password."""
    if not request.url.path.startswith("/api/auth/"):
        return await request_validation_exception_handler(request, error)
    fields = [detail["loc"][-1] for detail in error.errors()]
    message = next(
        (text for field, text in auth.FIELD_ERRORS.items() if field in fields),
        "Enter your email and password.",
    )
    return JSONResponse({"detail": message}, status_code=422)

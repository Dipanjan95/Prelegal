from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.types import Scope

from app.api import auth, chat, documents, health
from app.config import Settings
from app.database import create_database
from app.definitions import load_definitions
from app.security import FailedSignIns


class Frontend(StaticFiles):
    """The built frontend. Browsers check for a new version each time they use a file."""

    async def get_response(self, path: str, scope: Scope) -> Response:
        # Otherwise they guess how long to keep it, and show an old version after an update.
        response = await super().get_response(path, scope)
        response.headers["Cache-Control"] = "no-cache"
        return response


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
    app.mount("/", Frontend(directory=settings.static_dir, html=True))
    return app


async def explain_invalid_request(request: Request, error: RequestValidationError) -> Response:
    """
    FastAPI's message about an invalid request repeats it, with any password. That also
    fails if the request has something that can't be sent back, such as half a character.
    """
    errors = error.errors()
    if not request.url.path.startswith("/api/auth/"):
        detail = [{key: item[key] for key in ("type", "loc", "msg")} for item in errors]
        return JSONResponse({"detail": detail}, status_code=422)
    fields = [detail["loc"][-1] for detail in errors]
    message = next(
        (text for field, text in auth.FIELD_ERRORS.items() if field in fields),
        "Enter your email and password.",
    )
    return JSONResponse({"detail": message}, status_code=422)

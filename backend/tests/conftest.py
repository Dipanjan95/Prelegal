from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import llm
from app.config import BACKEND_DIR, Settings
from app.main import create_app


@pytest.fixture(autouse=True)
def no_real_ai(monkeypatch: pytest.MonkeyPatch) -> None:
    """Stops tests from calling the real model, which costs money and has a limit."""

    def fail(**_):
        pytest.fail("A test called the real AI model")

    monkeypatch.setattr(llm, "completion", fail)


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    """Settings for a temporary database and a small stand-in for the frontend."""
    static_dir = tmp_path / "out"
    (static_dir / "create").mkdir(parents=True)
    (static_dir / "index.html").write_text("Login page")
    (static_dir / "create" / "index.html").write_text("Create page")
    (static_dir / "404.html").write_text("Not found page")
    return Settings(
        database_path=tmp_path / "data" / "test.db",
        static_dir=static_dir,
        documents_dir=BACKEND_DIR.parent / "documents",
        openrouter_api_key="test-key",
    )


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    with TestClient(create_app(settings)) as client:
        yield client

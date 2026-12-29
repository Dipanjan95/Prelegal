from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    """Settings for a temporary database and a small stand-in for the frontend."""
    static_dir = tmp_path / "out"
    (static_dir / "nda").mkdir(parents=True)
    (static_dir / "index.html").write_text("Login page")
    (static_dir / "nda" / "index.html").write_text("NDA page")
    (static_dir / "404.html").write_text("Not found page")
    return Settings(database_path=tmp_path / "data" / "test.db", static_dir=static_dir)


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    with TestClient(create_app(settings)) as client:
        yield client

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import llm, security
from app.config import BACKEND_DIR, Settings
from app.main import create_app


@pytest.fixture(autouse=True)
def no_real_ai(monkeypatch: pytest.MonkeyPatch) -> None:
    """Stops tests from calling the real model, which costs money and has a limit."""

    def fail(**_):
        pytest.fail("A test called the real AI model")

    monkeypatch.setattr(llm, "completion", fail)


@pytest.fixture(autouse=True)
def fast_hashing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Hashing a password is slow on purpose, which the tests don't need."""
    monkeypatch.setitem(security.SCRYPT, "n", 2)


def sign_up(client: TestClient, email: str = "ada@example.com") -> None:
    response = client.post("/api/auth/sign-up", json={"email": email, "password": "password 1"})
    assert response.status_code == 201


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
def anonymous(settings: Settings) -> Iterator[TestClient]:
    with TestClient(create_app(settings)) as client:
        yield client


@pytest.fixture
def client(anonymous: TestClient) -> TestClient:
    """A browser in which Ada is signed in."""
    sign_up(anonymous)
    return anonymous


@pytest.fixture
def other_client(client: TestClient) -> TestClient:
    """Another browser for the same app, in which Bob is signed in."""
    other = TestClient(client.app)
    sign_up(other, "bob@example.com")
    return other

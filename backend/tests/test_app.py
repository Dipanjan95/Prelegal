import sqlite3
from contextlib import closing
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def test_health_is_ok_when_the_database_works(client: TestClient):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_fails_when_the_database_does_not_work(
    client: TestClient, settings: Settings
):
    with closing(sqlite3.connect(settings.database_path)) as connection:
        connection.execute("DROP TABLE users")
    assert client.get("/api/health").status_code == 503


def test_restarting_the_app_empties_the_database(settings: Settings):
    with TestClient(create_app(settings)):
        with closing(sqlite3.connect(settings.database_path)) as connection, connection:
            connection.execute("INSERT INTO users (email, password_hash) VALUES ('a', 'b')")
    with TestClient(create_app(settings)):
        with closing(sqlite3.connect(settings.database_path)) as connection:
            assert connection.execute("SELECT * FROM users").fetchall() == []


@pytest.mark.parametrize(
    ("path", "status", "text"),
    [
        ("/", 200, "Login page"),
        ("/create/", 200, "Create page"),
        ("/create", 200, "Create page"),
        ("/missing/", 404, "Not found page"),
    ],
)
def test_the_frontend_is_served(client: TestClient, path: str, status: int, text: str):
    response = client.get(path)
    assert response.status_code == status
    assert response.text == text


@pytest.mark.parametrize("path", ["/", "/create/", "/missing/"])
def test_browsers_check_for_a_new_version_of_the_frontend(client: TestClient, path: str):
    # Otherwise they can go on showing the old one after an update.
    response = client.get(path)
    assert response.headers["cache-control"] == "no-cache"
    if response.status_code == 200:
        again = client.get(path, headers={"If-None-Match": response.headers["etag"]})
        assert again.status_code == 304
        assert again.headers["cache-control"] == "no-cache"


def test_the_app_does_not_start_without_the_frontend(settings: Settings):
    with pytest.raises(RuntimeError, match="does not exist"):
        create_app(replace(settings, static_dir=settings.static_dir / "missing"))

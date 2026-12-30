import logging
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing

import pytest
from fastapi.testclient import TestClient

from app import accounts, security
from app.accounts import SESSION_COOKIE, SESSION_SECONDS
from app.config import Settings
from app.main import create_app
from app.security import FailedSignIns
from tests.conftest import sign_up

ADA = {"email": "ada@example.com", "password": "password 1"}


def query(settings: Settings, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(settings.database_path)) as connection:
        return connection.execute(sql).fetchall()


def test_signing_up_signs_the_user_in(anonymous: TestClient):
    assert anonymous.get("/api/auth/session").json() is None
    response = anonymous.post("/api/auth/sign-up", json=ADA)
    assert response.status_code == 201
    assert response.json() == {"email": "ada@example.com"}
    assert anonymous.get("/api/auth/session").json() == {"email": "ada@example.com"}


def test_the_cookie_is_protected(anonymous: TestClient):
    cookie = anonymous.post("/api/auth/sign-up", json=ADA).headers["set-cookie"]
    assert cookie.startswith(f"{SESSION_COOKIE}=")
    for attribute in ["HttpOnly", "SameSite=lax", "Path=/", f"Max-Age={SESSION_SECONDS}"]:
        assert attribute in cookie


def test_the_password_and_token_are_not_stored(client: TestClient, settings: Settings):
    stored = str(query(settings, "SELECT * FROM users") + query(settings, "SELECT * FROM sessions"))
    assert "ada@example.com" in stored
    assert "password 1" not in stored
    assert client.cookies[SESSION_COOKIE] not in stored


def test_the_user_can_come_back(client: TestClient):
    client.delete("/api/auth/session")
    assert client.get("/api/auth/session").json() is None
    # The case of the email and the spaces around it don't matter.
    response = client.post("/api/auth/session", json=ADA | {"email": " Ada@Example.com "})
    assert response.json() == {"email": "ada@example.com"}
    assert client.get("/api/auth/session").json() is not None


def test_signing_out_ends_the_session_and_not_only_the_cookie(client: TestClient):
    token = client.cookies[SESSION_COOKIE]
    assert client.delete("/api/auth/session").status_code == 204
    client.cookies.set(SESSION_COOKIE, token)
    assert client.get("/api/auth/session").json() is None


def test_each_sign_in_has_a_new_token_and_ends_the_old_one(client: TestClient, settings: Settings):
    old = client.cookies[SESSION_COOKIE]
    client.post("/api/auth/session", json=ADA)
    assert client.cookies[SESSION_COOKIE] != old
    assert query(settings, "SELECT COUNT(*) FROM sessions") == [(1,)]


def test_an_email_can_only_have_one_account(client: TestClient):
    response = client.post("/api/auth/sign-up", json=ADA | {"email": "ADA@example.com"})
    assert response.status_code == 409
    assert "Sign in instead" in response.json()["detail"]


def test_a_wrong_password_and_an_unknown_email_look_the_same(client: TestClient):
    wrong = client.post("/api/auth/session", json=ADA | {"password": "password 2"})
    unknown = client.post("/api/auth/session", json=ADA | {"email": "eve@example.com"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_guessing_passwords_is_blocked(client: TestClient):
    for _ in range(FailedSignIns.LIMIT):
        client.post("/api/auth/session", json=ADA | {"password": "a guess"})
    # Now even the right password has to wait.
    assert client.post("/api/auth/session", json=ADA).status_code == 429


def test_guessing_many_passwords_at_once_is_blocked_too(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    # A real hash is slow enough for the guesses to overlap.
    monkeypatch.setitem(security.SCRYPT, "n", 2**14)

    def guess(number: int) -> int:
        body = ADA | {"password": f"guess {number}"}
        return client.post("/api/auth/session", json=body).status_code

    with ThreadPoolExecutor(FailedSignIns.LIMIT * 2) as pool:
        statuses = list(pool.map(guess, range(FailedSignIns.LIMIT * 2)))
    assert statuses.count(401) == FailedSignIns.LIMIT
    assert statuses.count(429) == FailedSignIns.LIMIT


@pytest.mark.parametrize("token", ["", "forged"])
def test_a_forged_session_is_refused(anonymous: TestClient, token: str):
    anonymous.cookies.set(SESSION_COOKIE, token)
    assert anonymous.get("/api/auth/session").json() is None


def test_a_session_ends_after_a_week(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    later = accounts.time.time() + SESSION_SECONDS + 1
    monkeypatch.setattr(accounts.time, "time", lambda: later)
    assert client.get("/api/auth/session").json() is None


def test_a_restart_erases_accounts(client: TestClient, settings: Settings):
    token = client.cookies[SESSION_COOKIE]
    with TestClient(create_app(settings)) as restarted:
        restarted.cookies.set(SESSION_COOKIE, token)
        assert restarted.get("/api/auth/session").json() is None
        assert restarted.post("/api/auth/session", json=ADA).status_code == 401
        sign_up(restarted)


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"email": "ada"}, "Enter an email address"),
        ({"email": f"{'a' * 250}@example.com"}, "Enter an email address"),
        ({"email": "ada\0@example.com"}, "Enter an email address"),
        ({"password": "secret7"}, "from 8 to 200 characters"),
        ({"password": "secret" * 40}, "from 8 to 200 characters"),
        ({"password": ["secret"]}, "from 8 to 200 characters"),
    ],
)
def test_an_invalid_account_is_explained_without_repeating_the_password(
    anonymous: TestClient, caplog: pytest.LogCaptureFixture, changes: dict, message: str
):
    with caplog.at_level(logging.DEBUG):
        response = anonymous.post("/api/auth/sign-up", json=ADA | changes)
    assert response.status_code == 422
    assert message in response.json()["detail"]
    assert "secret" not in response.text + caplog.text


def test_a_password_that_is_not_text_is_refused(anonymous: TestClient):
    # JSON can have half of a character, which can't be hashed.
    body = '{"email": "ada@example.com", "password": "password \\\\ud800"}'.replace("\\\\", "\\")
    headers = {"Content-Type": "application/json"}
    response = anonymous.post("/api/auth/sign-up", content=body, headers=headers)
    assert response.status_code == 422


@pytest.mark.parametrize("path", ["sign-up", "session"])
def test_an_email_that_is_not_text_is_refused(anonymous: TestClient, path: str):
    body = r'{"email": "ada\ud800@example.com", "password": "password 1"}'
    headers = {"Content-Type": "application/json"}
    response = anonymous.post(f"/api/auth/{path}", content=body, headers=headers)
    assert response.status_code == 422
    assert "Enter an email address" in response.json()["detail"]


def test_other_sites_cannot_send_requests(client: TestClient):
    # A form on another site can only send text, and gets no permission to send JSON.
    headers = {"Content-Type": "text/plain", "Origin": "https://evil.example"}
    body = '{"email": "eve@example.com", "password": "password 1"}'
    assert client.post("/api/auth/sign-up", content=body, headers=headers).status_code == 422
    preflight = {"Origin": "https://evil.example", "Access-Control-Request-Method": "PUT"}
    response = client.options("/api/documents/1", headers=preflight)
    assert "access-control-allow-origin" not in response.headers

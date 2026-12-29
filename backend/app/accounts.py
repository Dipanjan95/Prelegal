"""Users, and the sessions that keep them signed in."""

import sqlite3
import time
from dataclasses import dataclass
from typing import Annotated
from urllib.parse import unquote

from fastapi import Depends, Header, HTTPException, Request

from app.database import Connection
from app.security import hash_password, hash_token, new_token, verify_password

SESSION_COOKIE = "prelegal_session"
SESSION_SECONDS = 7 * 24 * 60 * 60


@dataclass(frozen=True)
class User:
    id: int
    email: str


class EmailTaken(Exception):
    """There is already an account with this email."""


def create_user(connection: sqlite3.Connection, email: str, password: str) -> User:
    password_hash = hash_password(password)
    try:
        with connection:
            cursor = connection.execute(
                "INSERT INTO users (email, password_hash) VALUES (?, ?)", (email, password_hash)
            )
    except sqlite3.IntegrityError as error:
        raise EmailTaken from error
    return User(cursor.lastrowid, email)


def check_password(connection: sqlite3.Connection, email: str, password: str) -> User | None:
    """Finds the user with this email and password."""
    row = connection.execute(
        "SELECT id, email, password_hash FROM users WHERE email = ?", (email,)
    ).fetchone()
    if not row:
        # This takes as long as checking a password, so that the time doesn't show
        # whether there is an account.
        hash_password(password)
        return None
    id, email, password_hash = row
    return User(id, email) if verify_password(password, password_hash) else None


def start_session(connection: sqlite3.Connection, user: User) -> str:
    """Signs the user in, and returns the token for their browser."""
    token, now = new_token(), int(time.time())
    with connection:
        connection.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
        connection.execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            (hash_token(token), user.id, now + SESSION_SECONDS),
        )
    return token


def end_session(connection: sqlite3.Connection, token: str) -> None:
    with connection:
        connection.execute("DELETE FROM sessions WHERE token_hash = ?", (hash_token(token),))


def find_current_user(request: Request, connection: Connection) -> User | None:
    token = request.cookies.get(SESSION_COOKIE, "")
    row = connection.execute(
        "SELECT users.id, users.email FROM sessions JOIN users ON users.id = sessions.user_id"
        " WHERE sessions.token_hash = ? AND sessions.expires_at > ?",
        (hash_token(token), int(time.time())),
    ).fetchone()
    return User(*row) if row else None


def current_user(
    user: Annotated[User | None, Depends(find_current_user)],
    x_prelegal_user: Annotated[str, Header()] = "",
) -> User:
    """
    The user who is signed in. Without one, the request is refused. The header says
    whose page it is from, because someone else can have signed in from another tab.
    """
    page_owner = unquote(x_prelegal_user)
    if not user or (page_owner and page_owner != user.email):
        raise HTTPException(401, "Sign in to continue.")
    return user


CurrentUser = Annotated[User, Depends(current_user)]

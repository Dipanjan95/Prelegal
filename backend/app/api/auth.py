import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import AfterValidator, BaseModel, Field

from app.accounts import (
    SESSION_COOKIE,
    SESSION_SECONDS,
    EmailTaken,
    User,
    check_password,
    create_user,
    end_session,
    find_current_user,
    start_session,
)
from app.database import Connection

router = APIRouter(prefix="/auth")

# What to tell the user about a field that isn't valid. FastAPI's own message can
# repeat the password.
FIELD_ERRORS = {
    "email": "Enter an email address, such as name@example.com.",
    "password": "The password must have from 8 to 200 characters.",
}


def normalize_email(email: str) -> str:
    email = email.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise ValueError("Not an email address")
    # JSON can have invisible characters, and half of a character, which can't be stored.
    if not email.isprintable():
        raise ValueError("Not an email address")
    return email


class Credentials(BaseModel):
    email: Annotated[str, AfterValidator(normalize_email)]
    password: str = Field(min_length=1, max_length=200)


class NewAccount(Credentials):
    password: str = Field(min_length=8, max_length=200)


class Account(BaseModel):
    email: str


@router.post("/sign-up", status_code=201)
def sign_up(
    body: NewAccount, request: Request, response: Response, connection: Connection
) -> Account:
    try:
        user = create_user(connection, body.email, body.password)
    except EmailTaken as error:
        raise HTTPException(
            409, "There is already an account with this email. Sign in instead."
        ) from error
    return sign_in_browser(user, request, response, connection)


@router.post("/session")
def sign_in(
    body: Credentials, request: Request, response: Response, connection: Connection
) -> Account:
    failed_sign_ins = request.app.state.failed_sign_ins
    if not failed_sign_ins.try_add(body.email):
        raise HTTPException(429, "Too many wrong passwords. Try again in 15 minutes.")
    user = check_password(connection, body.email, body.password)
    if not user:
        raise HTTPException(401, "The email or password is wrong.")
    failed_sign_ins.clear(body.email)
    return sign_in_browser(user, request, response, connection)


@router.get("/session")
def get_account(user: Annotated[User | None, Depends(find_current_user)]) -> Account | None:
    """Tells the browser who is signed in, if anyone is."""
    return Account(email=user.email) if user else None


@router.delete("/session", status_code=204)
def sign_out(request: Request, response: Response, connection: Connection) -> None:
    end_session(connection, request.cookies.get(SESSION_COOKIE, ""))
    response.delete_cookie(SESSION_COOKIE)


def sign_in_browser(
    user: User, request: Request, response: Response, connection: Connection
) -> Account:
    # A session that the browser already had ends, whoever it was for.
    end_session(connection, request.cookies.get(SESSION_COOKIE, ""))
    response.set_cookie(
        SESSION_COOKIE,
        start_session(connection, user),
        max_age=SESSION_SECONDS,
        # Scripts can't read it, and other sites can't send it with a POST. It isn't
        # Secure, because Prelegal runs on this computer without HTTPS.
        httponly=True,
        samesite="lax",
    )
    return Account(email=user.email)

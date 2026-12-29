import sqlite3

from fastapi import APIRouter, HTTPException

from app.database import Connection

router = APIRouter()


@router.get("/health")
def health(connection: Connection) -> dict[str, str]:
    """Reports whether the app can serve requests, including the database."""
    try:
        connection.execute("SELECT 1 FROM users LIMIT 1")
    except sqlite3.Error as error:
        raise HTTPException(503, "The database is unavailable") from error
    return {"status": "ok"}

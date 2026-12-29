import sqlite3
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path
from typing import Annotated

from fastapi import Depends, Request

SCHEMA = Path(__file__).with_name("schema.sql")


def create_database(path: Path) -> None:
    """Creates an empty database, replacing any left by an earlier run."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.unlink(missing_ok=True)
    with closing(sqlite3.connect(path)) as connection:
        connection.executescript(SCHEMA.read_text(encoding="utf-8"))


def get_connection(request: Request) -> Iterator[sqlite3.Connection]:
    """Opens a connection for one request. Code that writes must commit."""
    # FastAPI may open, use and close the connection on different threads, but
    # never at the same time.
    connection = sqlite3.connect(
        request.app.state.settings.database_path, check_same_thread=False
    )
    with closing(connection):
        yield connection


Connection = Annotated[sqlite3.Connection, Depends(get_connection)]

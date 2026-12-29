import sqlite3
from contextlib import closing
from pathlib import Path

import pytest

from app.database import create_database

ADD_USER = "INSERT INTO users (email, password_hash) VALUES (?, 'hash')"


@pytest.fixture
def path(tmp_path: Path) -> Path:
    path = tmp_path / "new-folder" / "test.db"
    create_database(path)
    return path


def test_the_users_table_starts_empty(path: Path):
    with closing(sqlite3.connect(path)) as connection:
        columns = [row[1] for row in connection.execute("PRAGMA table_info(users)")]
        users = connection.execute("SELECT * FROM users").fetchall()
    assert columns == ["id", "email", "password_hash", "created_at"]
    assert users == []


def test_creating_the_database_again_discards_the_old_data(path: Path):
    with closing(sqlite3.connect(path)) as connection, connection:
        connection.execute(ADD_USER, ["ada@example.com"])
    create_database(path)
    with closing(sqlite3.connect(path)) as connection:
        assert connection.execute("SELECT * FROM users").fetchall() == []


def test_an_email_can_only_be_used_once_whatever_its_case(path: Path):
    with closing(sqlite3.connect(path)) as connection:
        connection.execute(ADD_USER, ["ada@example.com"])
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(ADD_USER, ["Ada@Example.com"])

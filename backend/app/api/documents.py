import json
import sqlite3
from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from app.accounts import CurrentUser
from app.database import Connection

router = APIRouter(prefix="/documents")

MAX_DOCUMENTS = 200

NOT_FOUND = "This document doesn’t exist. Documents are erased when Prelegal restarts."


class CamelCase(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class Draft(CamelCase):
    """What the browser saves. The details can be incomplete, or not valid yet."""

    kind: str
    edits: dict[str, Annotated[str, Field(max_length=20_000)]]
    started_on: date


class SavedDocument(CamelCase):
    id: UUID
    kind: str
    edits: dict[str, str]
    started_on: date
    updated_at: str


COLUMNS = "id, kind, edits, started_on, updated_at"


def to_document(row: tuple) -> SavedDocument:
    id, kind, edits, started_on, updated_at = row
    return SavedDocument(
        id=id, kind=kind, edits=json.loads(edits), started_on=started_on, updated_at=updated_at
    )


@router.get("")
def list_documents(user: CurrentUser, connection: Connection) -> list[SavedDocument]:
    """The user's documents, starting with the one that changed last."""
    rows = connection.execute(
        f"SELECT {COLUMNS} FROM documents WHERE user_id = ? ORDER BY updated_at DESC, rowid DESC",
        (user.id,),
    )
    return [to_document(row) for row in rows]


@router.get("/{id}")
def get_document(id: UUID, user: CurrentUser, connection: Connection) -> SavedDocument:
    row = connection.execute(
        f"SELECT {COLUMNS} FROM documents WHERE id = ? AND user_id = ?", (str(id), user.id)
    ).fetchone()
    if not row:
        raise HTTPException(404, NOT_FOUND)
    return to_document(row)


@router.put("/{id}", status_code=204)
def save_document(
    id: UUID, draft: Draft, request: Request, user: CurrentUser, connection: Connection
) -> None:
    """Saves a document, which is new if there isn't one with this id."""
    definition = request.app.state.definitions.get(draft.kind)
    if not definition or not draft.edits.keys() <= definition.input_ids():
        raise HTTPException(422, "This document has details that Prelegal doesn’t know.")

    with connection:
        if is_new_over_limit(connection, id, user.id):
            raise HTTPException(
                409, f"You have {MAX_DOCUMENTS} documents. Delete one to save this one."
            )
        saved = connection.execute(
            "INSERT INTO documents (id, user_id, kind, edits, started_on, updated_at)"
            " VALUES (?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))"
            " ON CONFLICT (id) DO UPDATE"
            " SET edits = excluded.edits, updated_at = excluded.updated_at"
            # Nobody can take over someone else's document by using its id.
            " WHERE user_id = excluded.user_id AND kind = excluded.kind",
            (str(id), user.id, draft.kind, json.dumps(draft.edits), draft.started_on.isoformat()),
        )
    if saved.rowcount == 0:
        raise HTTPException(404, NOT_FOUND)


def is_new_over_limit(connection: sqlite3.Connection, id: UUID, user_id: int) -> bool:
    count, has_this_one = connection.execute(
        "SELECT COUNT(*), COALESCE(MAX(id = ?), 0) FROM documents WHERE user_id = ?",
        (str(id), user_id),
    ).fetchone()
    return count >= MAX_DOCUMENTS and not has_this_one


@router.delete("/{id}", status_code=204)
def delete_document(id: UUID, user: CurrentUser, connection: Connection) -> None:
    with connection:
        deleted = connection.execute(
            "DELETE FROM documents WHERE id = ? AND user_id = ?", (str(id), user.id)
        )
    if deleted.rowcount == 0:
        raise HTTPException(404, NOT_FOUND)

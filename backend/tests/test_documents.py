import time
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.api import documents
from app.config import Settings
from app.main import create_app
from tests.conftest import sign_up

EDITS = {"party1Company": "Acme", "generalCapAmount": "::none::", "governingLaw": ""}


def draft(**changes) -> dict:
    return {
        "kind": "pilot",
        "edits": EDITS,
        "startedOn": "2026-12-30",
    } | changes


def save(client: TestClient, id=None, **changes) -> str:
    id = str(id or uuid4())
    response = client.put(f"/api/documents/{id}", json=draft(**changes))
    assert response.status_code == 204, response.text
    return id


def test_a_document_can_be_saved_and_opened_again(client: TestClient):
    assert client.get("/api/documents").json() == []
    id = save(client)
    saved = client.get(f"/api/documents/{id}").json()
    assert saved.pop("updatedAt").endswith("Z")
    assert saved == {"id": id, "kind": "pilot", "edits": EDITS, "startedOn": "2026-12-30"}
    assert [document["id"] for document in client.get("/api/documents").json()] == [id]


def test_saving_again_changes_the_same_document(client: TestClient):
    id = save(client)
    save(client, id, edits={"party1Company": "Acme, Inc."}, startedOn="2027-02-01")
    [saved] = client.get("/api/documents").json()
    assert saved["edits"] == {"party1Company": "Acme, Inc."}
    # The document keeps the date on which it was started.
    assert saved["startedOn"] == "2026-12-30"


def test_the_document_that_changed_last_is_first(client: TestClient):
    first, second = save(client), save(client)
    assert [d["id"] for d in client.get("/api/documents").json()] == [second, first]
    # The clock of Windows only moves every 16 ms, and the times have to differ.
    time.sleep(0.02)
    save(client, first)
    assert [d["id"] for d in client.get("/api/documents").json()] == [first, second]


def test_details_can_be_incomplete_or_not_valid_yet(client: TestClient):
    save(client, kind="mutual-nda", edits={"mndaTermYears": "abc", "party1Name": "山" * 5000})


def test_users_only_reach_their_own_documents(client: TestClient, other_client: TestClient):
    id = save(client)
    assert other_client.get("/api/documents").json() == []
    assert other_client.get(f"/api/documents/{id}").status_code == 404
    assert other_client.delete(f"/api/documents/{id}").status_code == 404
    theirs = draft(edits={"party1Company": "Bob Co"})
    assert other_client.put(f"/api/documents/{id}", json=theirs).status_code == 404

    assert client.get(f"/api/documents/{id}").json()["edits"] == EDITS
    assert other_client.get("/api/documents").json() == []


def test_a_page_only_works_for_the_user_it_belongs_to(other_client: TestClient):
    # Ada's page is still open in a tab, and Bob has signed in from another one.
    id = save(other_client)
    headers = {"X-Prelegal-User": "ada%40example.com"}
    for method, path, body in [
        ("GET", "/api/documents", None),
        ("GET", f"/api/documents/{id}", None),
        ("PUT", f"/api/documents/{uuid4()}", draft()),
        ("DELETE", f"/api/documents/{id}", None),
        ("POST", "/api/chat", {}),
    ]:
        response = other_client.request(method, path, json=body, headers=headers)
        assert response.status_code == 401, (method, path)
    headers = {"X-Prelegal-User": "bob%40example.com"}
    assert len(other_client.get("/api/documents", headers=headers).json()) == 1


def test_a_document_can_be_deleted(client: TestClient):
    id = save(client)
    assert client.delete(f"/api/documents/{id}").status_code == 204
    assert client.get(f"/api/documents/{id}").status_code == 404
    assert client.delete(f"/api/documents/{id}").status_code == 404


@pytest.mark.parametrize(
    "changes",
    [
        {"kind": "will"},
        {"edits": {"salary": "1"}},
        {"edits": {"party1Company": "x" * 20_001}},
        {"edits": {"party1Company": 1}},
        {"startedOn": "today"},
    ],
)
def test_a_draft_that_prelegal_cannot_open_is_refused(client: TestClient, changes: dict):
    response = client.put(f"/api/documents/{uuid4()}", json=draft(**changes))
    assert response.status_code == 422
    assert client.get("/api/documents").json() == []


@pytest.mark.parametrize("edits", [r'{"party1Company": "\ud83d"}', r'{"\ud83d": 1}', '{"fees": NaN}'])
def test_details_that_are_not_text_are_refused(client: TestClient, edits: str):
    # The answer can't repeat them, because they can't be sent as JSON.
    body = f'{{"kind": "pilot", "edits": {edits}, "startedOn": "2026-12-30"}}'
    headers = {"Content-Type": "application/json"}
    response = client.put(f"/api/documents/{uuid4()}", content=body, headers=headers)
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][:2] == ["body", "edits"]


def test_the_kind_of_a_document_cannot_change(client: TestClient):
    id = save(client)
    body = draft(kind="ai-addendum", edits={})
    assert client.put(f"/api/documents/{id}", json=body).status_code == 404


def test_the_number_of_documents_is_limited(
    client: TestClient, other_client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setattr(documents, "MAX_DOCUMENTS", 2)
    first, _ = save(client), save(client)
    assert client.put(f"/api/documents/{uuid4()}", json=draft()).status_code == 409
    # The limit is for each user, and doesn't stop changes.
    save(client, first)
    save(other_client)


@pytest.mark.parametrize("method", ["GET", "PUT", "DELETE"])
def test_documents_are_only_for_users(anonymous: TestClient, method: str):
    body = draft() if method == "PUT" else None
    path = f"/api/documents/{uuid4()}"
    assert anonymous.request(method, path, json=body).status_code == 401
    assert anonymous.get("/api/documents").status_code == 401


def test_a_restart_erases_documents(client: TestClient, settings: Settings):
    save(client)
    with TestClient(create_app(settings)) as restarted:
        sign_up(restarted)
        assert restarted.get("/api/documents").json() == []

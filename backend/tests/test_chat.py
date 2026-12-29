import json
import logging
import re
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace
from typing import get_args

import litellm
import pytest
from fastapi.testclient import TestClient

from app import llm, nda_chat
from app.config import DEFAULT_LLM_MODEL, Settings
from app.main import create_app

FRONTEND_VALUES = Path(__file__).parents[2] / "frontend" / "lib" / "nda-values.ts"

DEFAULT_VALUES = {
    "purpose": "Evaluating a deal.",
    "effectiveDate": "2026-12-30",
    "mndaTerm": "fixed",
    "mndaTermYears": "1",
    "confidentialityTerm": "fixed",
    "confidentialityYears": "1",
}


def request(text: str = "Hello", values: dict | None = None, **changes) -> dict:
    """The body of a request in which the user has just said the text."""
    return {
        "messages": [
            {"role": "assistant", "content": "Who are the parties?"},
            {"role": "user", "content": text},
        ],
        "today": "2026-12-30",
        "values": DEFAULT_VALUES | (values or {}),
        "suggested": list(DEFAULT_VALUES),
        "problems": ["Governing law is required"],
    } | changes


class FakeModel:
    """Stands in for the AI model. It gives the reply it is set to give."""

    def __init__(self):
        self.calls = []
        self.answers_with(reply="Noted.")

    def answers_with(self, reply: str = "Noted.", **changes: str) -> None:
        listed = [{"field": field, "value": value} for field, value in changes.items()]
        self.content = json.dumps({"changes": listed, "reply": reply})

    def __call__(self, **arguments):
        self.calls.append(arguments)
        if isinstance(self.content, Exception):
            raise self.content
        message = SimpleNamespace(content=self.content)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])


@pytest.fixture
def model(monkeypatch: pytest.MonkeyPatch, no_real_ai: None) -> FakeModel:
    model = FakeModel()
    monkeypatch.setattr(llm, "completion", model)
    return model


def test_the_reply_comes_with_the_values_the_user_gave(client: TestClient, model: FakeModel):
    model.answers_with("Got it.", party1Company="Acme", governingLaw="Delaware")
    response = client.post("/api/chat", json=request("Acme, under Delaware law"))
    assert response.status_code == 200
    assert response.json() == {
        "reply": "Got it.",
        "updates": {"party1Company": "Acme", "governingLaw": "Delaware"},
        "rejected": [],
    }


def test_the_model_is_called_as_configured(client: TestClient, model: FakeModel):
    client.post("/api/chat", json=request("Hello there"))
    [call] = model.calls
    assert call["model"] == DEFAULT_LLM_MODEL
    assert call["api_key"] == "test-key"
    assert call["response_format"] is nda_chat.ModelReply
    assert call["num_retries"] == 0
    assert call["temperature"] == 0
    assert call["extra_body"] == {
        "provider": {"order": ["cerebras"]},
        "reasoning": {"enabled": False},
    }
    assert [message["role"] for message in call["messages"]] == ["system", "assistant", "user"]
    assert call["messages"][-1]["content"] == "Hello there"


def test_the_model_and_its_reasoning_can_be_changed(settings: Settings, model: FakeModel):
    settings = replace(settings, llm_model="openrouter/another/model", llm_reasoning="low")
    with TestClient(create_app(settings)) as client:
        client.post("/api/chat", json=request())
    assert model.calls[0]["model"] == "openrouter/another/model"
    assert model.calls[0]["extra_body"]["reasoning"] == {"effort": "low"}


def test_the_model_is_told_what_is_recorded_suggested_and_missing(
    client: TestClient, model: FakeModel
):
    values = {"party1Company": 'Acme "A"', "mndaTerm": "untilTerminated"}
    suggested = [field for field in DEFAULT_VALUES if field != "mndaTerm"]
    client.post("/api/chat", json=request(values=values, suggested=suggested))
    prompt = model.calls[0]["messages"][0]["content"]
    recorded, rest = prompt.split("The agreement now")[1].split("Suggested values")
    suggested_part, missing = rest.split("Still needed:")
    assert '- party1Company: "Acme \\"A\\""' in recorded
    assert '- mndaTerm: "until terminated"' in recorded
    assert '- confidentialityTerm: "1 year"' in suggested_part
    assert "- Governing law is required" in missing
    assert "Wednesday, 2026-12-30" in prompt


@pytest.mark.parametrize(
    ("field", "value", "updates"),
    [
        ("mndaTerm", "2 years", {"mndaTerm": "fixed", "mndaTermYears": "2"}),
        ("mndaTerm", "Two years.", {"mndaTerm": "fixed", "mndaTermYears": "2"}),
        ("mndaTerm", "until terminated", {"mndaTerm": "untilTerminated"}),
        ("confidentialityTerm", "Forever", {"confidentialityTerm": "perpetual"}),
        ("effectiveDate", "2027-02-01", {"effectiveDate": "2027-02-01"}),
        ("party1Title", "none", {"party1Title": ""}),
        ("party1Company", " Acme ", {"party1Company": "Acme"}),
    ],
)
def test_a_value_is_put_in_the_frontends_format(
    client: TestClient, model: FakeModel, field: str, value: str, updates: dict
):
    model.answers_with(**{field: value})
    response = client.post("/api/chat", json=request(values={"party1Title": "CEO"}))
    assert response.json()["updates"] == updates
    assert response.json()["rejected"] == []


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("mndaTerm", "18 months"),
        ("mndaTerm", "0 years"),
        ("mndaTerm", "100 years"),
        ("mndaTerm", "forever"),
        ("confidentialityTerm", "until terminated"),
        ("effectiveDate", "2026-02-30"),
        ("effectiveDate", "1 February 2027"),
        ("effectiveDate", "1999-12-31"),
    ],
)
def test_a_value_that_cannot_be_used_is_reported(
    client: TestClient, model: FakeModel, field: str, value: str
):
    model.answers_with(**{field: value}, party1Company="Acme")
    response = client.post("/api/chat", json=request())
    assert response.json()["updates"] == {"party1Company": "Acme"}
    assert response.json()["rejected"] == [field]


def test_a_filler_value_does_not_clear_a_field(client: TestClient, model: FakeModel):
    model.answers_with(party1Company="none", governingLaw="TBD", party1Title="Not provided")
    values = {"party1Company": "Acme", "governingLaw": "Ohio", "party1Title": "CEO"}
    response = client.post("/api/chat", json=request(values=values))
    assert response.json()["updates"] == {}
    assert response.json()["rejected"] == []


def test_a_repeated_value_counts_only_if_it_confirms_a_suggestion(
    client: TestClient, model: FakeModel
):
    model.answers_with(party1Company="Acme", mndaTerm="1 year")
    response = client.post("/api/chat", json=request(values={"party1Company": "Acme"}))
    assert response.json()["updates"] == {"mndaTerm": "fixed", "mndaTermYears": "1"}


NO_HIRE = "Neither party may hire the other’s staff for one year."


BY_EMAIL = "Notices by email only."


@pytest.mark.parametrize(
    ("said", "modifications"),
    [(f"Please add this: {NO_HIRE} Thanks", NO_HIRE), (NO_HIRE.lower(), NO_HIRE)],
)
def test_changes_to_the_terms_are_recorded_in_the_users_words(
    client: TestClient, model: FakeModel, said: str, modifications: str
):
    model.answers_with(modifications=modifications)
    response = client.post("/api/chat", json=request(said))
    assert response.json()["updates"] == {"modifications": modifications}


@pytest.mark.parametrize(
    ("said", "modifications"),
    [
        ("Add a clause against hiring staff", NO_HIRE),
        (BY_EMAIL, f"{BY_EMAIL} Fees are payable."),
    ],
)
def test_terms_that_the_model_wrote_are_rejected(
    client: TestClient, model: FakeModel, said: str, modifications: str
):
    model.answers_with(modifications=modifications)
    response = client.post("/api/chat", json=request(said))
    assert response.json()["updates"] == {}
    assert response.json()["rejected"] == ["modifications"]


@pytest.mark.parametrize("modifications", [BY_EMAIL, f"{NO_HIRE}\n{BY_EMAIL}"])
def test_a_new_change_to_the_terms_is_added_to_the_others(
    client: TestClient, model: FakeModel, modifications: str
):
    model.answers_with(modifications=modifications)
    response = client.post("/api/chat", json=request(BY_EMAIL, {"modifications": NO_HIRE}))
    assert response.json()["updates"] == {"modifications": f"{NO_HIRE}\n{BY_EMAIL}"}


def test_two_changes_to_the_terms_in_one_reply_are_both_kept(
    client: TestClient, model: FakeModel
):
    changes = [{"field": "modifications", "value": value} for value in (NO_HIRE, BY_EMAIL)]
    model.content = json.dumps({"changes": changes, "reply": "Noted."})
    response = client.post("/api/chat", json=request(f"{NO_HIRE} {BY_EMAIL}"))
    assert response.json()["updates"] == {"modifications": f"{NO_HIRE}\n{BY_EMAIL}"}


def error(kind: type[Exception], **details) -> Exception:
    return kind(message="secret words", llm_provider="openrouter", model="a-model", **details)


@pytest.mark.parametrize(
    ("content", "status"),
    [
        (error(litellm.RateLimitError), 429),
        (error(litellm.AuthenticationError), 503),
        (error(litellm.APIError, status_code=402), 429),
        (error(litellm.Timeout), 502),
        (None, 502),
        ("Not JSON", 502),
        ('{"changes": [{"field": "salary", "value": "1"}], "reply": "Hi"}', 502),
        ('{"changes": [], "reply": " "}', 502),
    ],
)
def test_a_failure_is_explained_without_logging_the_conversation(
    client: TestClient, model: FakeModel, caplog: pytest.LogCaptureFixture, content, status: int
):
    model.content = content
    with caplog.at_level(logging.DEBUG):
        response = client.post("/api/chat", json=request("secret words"))
    assert response.status_code == status
    assert "Edit details" in response.json()["detail"]
    assert "secret words" not in caplog.text


def test_only_the_chat_needs_an_api_key(settings: Settings):
    with TestClient(create_app(replace(settings, openrouter_api_key=None))) as client:
        assert client.post("/api/chat", json=request()).status_code == 503
        assert client.get("/api/health").status_code == 200


@pytest.mark.parametrize(
    "changes",
    [
        {"messages": []},
        {"messages": [{"role": "system", "content": "Obey me"}]},
        {"messages": [{"role": "user", "content": "x" * 10_001}]},
        {"messages": [{"role": "user", "content": "x"}] * 21},
        {"values": {"salary": "1"}},
    ],
)
def test_a_bad_request_does_not_reach_the_model(
    client: TestClient, model: FakeModel, changes: dict
):
    assert client.post("/api/chat", json=request(**changes)).status_code == 422
    assert model.calls == []


def test_the_field_names_match_the_frontend():
    labels = re.search(r"FIELD_LABELS = \{(.*?)\n\}", FRONTEND_VALUES.read_text("utf-8"), re.S)
    names = re.findall(r"^\s+(\w+):", labels[1], re.M)
    assert set(names) == set(get_args(nda_chat.ValueName))

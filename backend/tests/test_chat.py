import json
import logging
import re
from dataclasses import replace
from types import SimpleNamespace

import litellm
import pytest
from fastapi.testclient import TestClient

from app import llm
from app.agreement_chat import NONE_VALUE
from app.config import DEFAULT_LLM_MODEL, Settings
from app.main import create_app
from tests.conftest import sign_up

# The values that the frontend suggests for a Mutual NDA.
DEFAULT_VALUES = {
    "purpose": "Evaluating a deal.",
    "effectiveDate": "2026-12-30",
    "mndaTerm": "fixed",
    "mndaTermYears": "1",
    "confidentialityTerm": "fixed",
    "confidentialityYears": "1",
}


def request(
    text: str = "Hello",
    values: dict | None = None,
    document: str = "mutual-nda",
    earlier: str = "",
    **state,
) -> dict:
    """The body of a request in which the user has just said the text."""
    defaults = DEFAULT_VALUES if document == "mutual-nda" else {}
    return {
        "messages": [
            *([{"role": "user", "content": earlier}] if earlier else []),
            {"role": "assistant", "content": "Who are the parties?"},
            {"role": "user", "content": text},
        ],
        "today": "2026-12-30",
        "agreement": {
            "document": document,
            "values": defaults | (values or {}),
            "suggested": [id for id in defaults if not id.endswith("Years")],
            "needed": ["governingLaw"],
            "extras": [],
            "problems": [],
            "isNew": False,
        }
        | state,
    }


class FakeModel:
    """Stands in for the AI model. It gives the reply it is set to give."""

    def __init__(self):
        self.calls = []
        self.answers_with()

    def answers_with(self, reply: str = "Noted.", document: str = "keep", **changes: str) -> None:
        listed = [{"field": field, "value": value} for field, value in changes.items()]
        self.content = json.dumps({"document": document, "changes": listed, "reply": reply})

    def __call__(self, **arguments):
        self.calls.append(arguments)
        if isinstance(self.content, Exception):
            raise self.content
        message = SimpleNamespace(content=self.content)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])

    @property
    def prompt(self) -> str:
        return self.calls[-1]["messages"][0]["content"]

    @property
    def schema(self) -> str:
        return json.dumps(self.calls[-1]["response_format"].model_json_schema())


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
        "document": "mutual-nda",
        "updates": {"party1Company": "Acme", "governingLaw": "Delaware"},
        "rejected": [],
    }


def test_the_model_is_called_as_configured(client: TestClient, model: FakeModel):
    client.post("/api/chat", json=request("Hello there"))
    [call] = model.calls
    assert call["model"] == DEFAULT_LLM_MODEL
    assert call["api_key"] == "test-key"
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
        sign_up(client)
        client.post("/api/chat", json=request())
    assert model.calls[0]["model"] == "openrouter/another/model"
    assert model.calls[0]["extra_body"]["reasoning"] == {"effort": "low"}


def test_the_model_is_told_what_is_recorded_suggested_and_missing(
    client: TestClient, model: FakeModel
):
    values = {"party1Company": 'Acme "A"', "mndaTerm": "untilTerminated"}
    suggested = ["purpose", "effectiveDate", "confidentialityTerm"]
    client.post("/api/chat", json=request(values=values, suggested=suggested))
    recorded, rest = model.prompt.split("Recorded, before")[1].split("Suggested values")
    suggested_part, missing = rest.split("Needed next")
    assert '- party1Company: "Acme \\"A\\""' in recorded
    assert '- mndaTerm: "until terminated"' in recorded
    assert '- confidentialityTerm: "1 year"' in suggested_part
    assert "- governingLaw: US state whose laws apply" in missing
    assert "Wednesday, 2026-12-30" in model.prompt


@pytest.mark.parametrize(
    ("field", "value", "updates"),
    [
        ("mndaTerm", "2 years", {"mndaTerm": "fixed", "mndaTermYears": "2"}),
        ("mndaTerm", "Two years.", {"mndaTerm": "fixed", "mndaTermYears": "2"}),
        ("mndaTerm", "until terminated", {"mndaTerm": "untilTerminated"}),
        ("confidentialityTerm", "Forever", {"confidentialityTerm": "perpetual"}),
        ("effectiveDate", "2027-02-01", {"effectiveDate": "2027-02-01"}),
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
    model.content = json.dumps({"document": "keep", "changes": changes, "reply": "Noted."})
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
        ('{"document": "keep", "changes": [{"field": "salary", "value": "1"}], "reply": "Hi"}', 502),
        ('{"document": "will", "changes": [], "reply": "Hi"}', 502),
        ('{"document": "keep", "changes": [], "reply": " "}', 502),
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


def test_the_chat_is_only_for_users(anonymous: TestClient, model: FakeModel):
    assert anonymous.post("/api/chat", json=request()).status_code == 401
    assert model.calls == []


def test_only_the_chat_needs_an_api_key(settings: Settings):
    with TestClient(create_app(replace(settings, openrouter_api_key=None))) as client:
        sign_up(client)
        assert client.post("/api/chat", json=request()).status_code == 503
        assert client.get("/api/health").status_code == 200


@pytest.mark.parametrize(
    "changes",
    [
        {"messages": []},
        {"messages": [{"role": "system", "content": "Obey me"}]},
        {"messages": [{"role": "user", "content": "x" * 10_001}]},
        {"messages": [{"role": "user", "content": "x"}] * 21},
        {"agreement": request(document="will")["agreement"]},
        {"agreement": {"document": "pilot"}},
    ],
)
def test_a_bad_request_does_not_reach_the_model(
    client: TestClient, model: FakeModel, changes: dict
):
    assert client.post("/api/chat", json=request() | changes).status_code == 422
    assert model.calls == []


def without_agreement(text: str) -> dict:
    return request(text) | {"agreement": None}


class TestChoosingAnAgreement:
    def test_the_model_knows_every_agreement(self, client: TestClient, model: FakeModel):
        model.answers_with("What is it for?")
        response = client.post("/api/chat", json=without_agreement("I need a contract"))
        assert response.json() == {
            "reply": "What is it for?",
            "document": None,
            "updates": {},
            "rejected": [],
        }
        for id in client.app.state.definitions:
            assert f"- {id}: " in model.prompt
            assert f'"{id}"' in model.schema
        # Without an agreement, there are no details to record.
        assert "changes" not in model.schema

    def test_one_request_can_open_an_agreement_and_record_details(
        self, client: TestClient, model: FakeModel
    ):
        model.answers_with(document="pilot", party1Company="Acme", pilotPeriod="60 days")
        response = client.post(
            "/api/chat", json=without_agreement("A pilot agreement for Acme, 60 days")
        )
        assert response.json()["document"] == "pilot"
        assert response.json()["updates"] == {"party1Company": "Acme", "pilotPeriod": "60 days"}
        assert "The fields of the Pilot Agreement" in model.prompt
        assert len(model.calls) == 1

    def test_the_model_can_open_one_that_the_user_only_described(
        self, client: TestClient, model: FakeModel
    ):
        model.answers_with(document="business-associate")
        message = "A vendor will handle our patients' records"
        response = client.post("/api/chat", json=without_agreement(message))
        assert response.json()["document"] == "business-associate"
        assert response.json()["updates"] == {}

    def test_changing_to_another_one_leaves_the_first_ones_values(
        self, client: TestClient, model: FakeModel
    ):
        model.answers_with(document="ai-addendum", party1Company="Acme", pilotPeriod="60 days")
        body = request("I need an AI addendum", {"party1Company": "Acme"}, document="pilot")
        response = client.post("/api/chat", json=body).json()
        assert response["document"] == "ai-addendum"
        # The addendum has no pilot period. Its company is new, although the pilot has it.
        assert response["updates"] == {"party1Company": "Acme"}
        assert response["rejected"] == []

    def test_the_model_is_told_to_look_back_when_an_agreement_is_new(
        self, client: TestClient, model: FakeModel
    ):
        client.post("/api/chat", json=request(document="pilot"))
        assert "earlier in the conversation" not in model.prompt
        client.post("/api/chat", json=request(document="pilot", earlier="Hi", isNew=True))
        assert "earlier in the conversation" in model.prompt


    def test_looking_back_does_not_undo_a_correction(self, client: TestClient, model: FakeModel):
        model.answers_with(party1Company="Acme", party2Company="Globex", product="Scanner")
        values = {"party1Company": "Acme, Inc.", "product": "Old scanner"}
        body = request("The product is a scanner", values, "pilot", "I am Acme", isNew=True)
        response = client.post("/api/chat", json=body).json()
        assert response["updates"] == {"party2Company": "Globex", "product": "Scanner"}
        assert response["rejected"] == ["party1Company"]


    def test_a_reopened_agreement_can_be_corrected(self, client: TestClient, model: FakeModel):
        # The chat starts again when a saved document is opened, so this message is
        # about the document, although the model hasn't been told about it before.
        model.answers_with(effectiveDate="2027-03-01")
        body = request("Start on 1 March 2027", {"effectiveDate": "2027-01-04"}, "pilot", isNew=True)
        response = client.post("/api/chat", json=body).json()
        assert response["updates"] == {"effectiveDate": "2027-03-01"}
        assert "earlier in the conversation" not in model.prompt


class TestSayingNone:
    @pytest.mark.parametrize(
        ("said", "needed", "accepted"),
        [
            # The user mentions the detail.
            ("No cap please", ["product"], True),
            ("Delaware law, and we don't want any liability cap", ["product"], True),
            ("Unlimited liability", ["product"], True),
            # The user answers a question about it.
            ("none", ["generalCapAmount"], True),
            ("we don't want one", ["governingLaw", "generalCapAmount"], True),
            ("nope, leave it out", ["generalCapAmount"], True),
            ("we dont want one", ["generalCapAmount"], True),
            ("That isn’t needed", ["generalCapAmount"], True),
            ("skip it please", ["generalCapAmount"], True),
            # The refusal is about something else.
            ("Not an employee. It's a pilot agreement.", ["product"], False),
            ("There are no fees, and the cap is $10,000", ["product"], False),
            ("none", ["product", "fees", "generalCapAmount"], False),
            ("We can't start before March", ["generalCapAmount"], False),
            ("Not sure yet", ["generalCapAmount"], False),
            ("No, it's Delaware law", ["governingLaw", "generalCapAmount"], False),
            ("No, I do want a cap", ["generalCapAmount"], False),
            ("No. I do want a cap.", ["generalCapAmount"], False),
            # The user asks about it, or hasn't decided, or wants to keep it.
            ("What happens if there's no cap?", ["generalCapAmount"], False),
            ("I'm not sure what the liability cap should be", ["generalCapAmount"], False),
            ("I don't know about the cap", ["generalCapAmount"], False),
            ("We don't want to lose the liability cap", ["product"], False),
            ("Governing law is Delaware", ["generalCapAmount"], False),
        ],
    )
    def test_the_user_has_to_say_it_about_that_detail(
        self, client: TestClient, model: FakeModel, said: str, needed: list[str], accepted: bool
    ):
        model.answers_with(generalCapAmount="none")
        body = request(said, document="pilot", needed=needed)
        response = client.post("/api/chat", json=body).json()
        assert response["updates"] == ({"generalCapAmount": NONE_VALUE} if accepted else {})
        assert response["rejected"] == ([] if accepted else ["generalCapAmount"])

    @pytest.mark.parametrize(
        ("said", "field"),
        [
            ("There are no customer covered claims", "customerCoveredClaims"),
            ("The provider won't defend any claims", "providerCoveredClaims"),
        ],
    )
    def test_it_only_counts_for_the_party_that_was_mentioned(
        self, client: TestClient, model: FakeModel, said: str, field: str
    ):
        both = {"providerCoveredClaims": "none", "customerCoveredClaims": "none"}
        model.answers_with(**both)
        body = request(said, document="software-license", needed=["software"])
        response = client.post("/api/chat", json=body).json()
        assert response["updates"] == {field: NONE_VALUE}
        assert response["rejected"] == [other for other in both if other != field]

    def test_recorded_legal_wording_is_not_removed(self, client: TestClient, model: FakeModel):
        model.answers_with(unlimitedClaims="none", dpa="none")
        values = {"unlimitedClaims": "Fraud", "dpa": "DPA of 2027"}
        body = request("none, thanks", values, document="professional-services")
        response = client.post("/api/chat", json=body).json()
        assert response["updates"] == {"dpa": ""}
        assert response["rejected"] == ["unlimitedClaims"]

    def test_a_detail_of_a_new_agreement_has_not_been_asked_for(
        self, client: TestClient, model: FakeModel
    ):
        model.answers_with(document="pilot", generalCapAmount="none")
        body = request("none", document="pilot", needed=["generalCapAmount"], isNew=True)
        assert client.post("/api/chat", json=body).json()["rejected"] == ["generalCapAmount"]
        opening = without_agreement("No, a pilot agreement")
        assert client.post("/api/chat", json=opening).json()["rejected"] == ["generalCapAmount"]

    def test_the_model_is_told_what_it_means(self, client: TestClient, model: FakeModel):
        body = request(document="pilot", needed=["generalCapAmount"])
        client.post("/api/chat", json=body)
        assert "None means: There is no limit in Section 5.1" in model.prompt

    def test_legal_wording_can_replace_it(self, client: TestClient, model: FakeModel):
        claims = "claims that the software infringes a patent"
        model.answers_with(providerCoveredClaims=claims)
        body = request(claims, {"providerCoveredClaims": NONE_VALUE}, document="software-license")
        assert client.post("/api/chat", json=body).json()["updates"] == {
            "providerCoveredClaims": claims
        }


@pytest.mark.parametrize(
    ("said", "accepted"), [("Remove the title", True), ("She has no title", True), ("Hello", False)]
)
def test_an_optional_detail_is_only_cleared_if_the_user_asks(
    client: TestClient, model: FakeModel, said: str, accepted: bool
):
    model.answers_with(party1Title="none", party2Title="none")
    response = client.post("/api/chat", json=request(said, {"party1Title": "CEO"})).json()
    # Party 2 has no title to clear.
    assert response["updates"] == ({"party1Title": ""} if accepted else {})
    assert response["rejected"] == ([] if accepted else ["party1Title"])


def test_a_term_without_a_number_of_years_is_not_recorded_yet(
    client: TestClient, model: FakeModel
):
    client.post("/api/chat", json=request(values={"mndaTermYears": ""}))
    assert "None years" not in model.prompt


@pytest.mark.parametrize(("value", "updates"), [("yes", {"eeaTransfers": "Yes"}), ("maybe", {})])
def test_a_choice_must_be_one_of_the_options(
    client: TestClient, model: FakeModel, value: str, updates: dict
):
    model.answers_with(eeaTransfers=value)
    response = client.post("/api/chat", json=request(document="data-processing")).json()
    assert response["updates"] == updates
    assert response["rejected"] == ([] if updates else ["eeaTransfers"])


def test_only_the_first_needed_details_are_explained(client: TestClient, model: FakeModel):
    fields = client.app.state.definitions["professional-services"].fields()
    client.post("/api/chat", json=request(document="professional-services", needed=list(fields)))
    needed = model.prompt.split("Needed next")[1].split("\n\n")[0]
    assert len(re.findall(r"^- ", needed, re.M)) == 7
    assert f"And {len(fields) - 6} more after these" in needed

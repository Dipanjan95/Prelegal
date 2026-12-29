import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.agreement_chat import NONE_VALUE
from app.config import BACKEND_DIR
from app.definitions import find_named, load_definitions

DOCUMENTS = BACKEND_DIR.parent / "documents"
DEFINITIONS = load_definitions(DOCUMENTS)


def test_there_are_eleven_agreements():
    assert len(DEFINITIONS) == 11
    assert all((DOCUMENTS / f"{id}.json").exists() for id in DEFINITIONS)


def test_the_parties_have_the_same_fields_as_in_the_frontend():
    source = (BACKEND_DIR.parent / "frontend" / "lib" / "definitions.ts").read_text("utf-8")
    fields = DEFINITIONS["pilot"].fields()
    for part, label in [
        ("Company", "Provider company"),
        ("Name", "Provider name"),
        ("Title", "Provider title"),
        ("Address", "Provider notice address"),
    ]:
        assert fields[f"party1{part}"].label == label
        assert f"id: `${{id}}{part}`" in source
        if part != "Company":  # Its hint comes from the definition.
            assert f'hint: "{fields[f"party1{part}"].hint}"' in source
    # The terms of the AI Addendum don't mention an address.
    assert "party1Address" not in DEFINITIONS["ai-addendum"].fields()


def test_every_detail_that_can_be_none_has_words_for_it():
    for definition in DEFINITIONS.values():
        for field in definition.fields().values():
            assert bool(field.keywords) == (field.need == "decide"), field.id


def test_none_is_stored_in_the_same_way_as_in_the_frontend():
    source = (BACKEND_DIR.parent / "frontend" / "lib" / "definitions.ts").read_text("utf-8")
    assert f'export const NONE = "{NONE_VALUE}";' in source


def test_a_misspelled_property_is_an_error(tmp_path: Path):
    definition = json.loads((DOCUMENTS / "pilot.json").read_text("utf-8"))
    definition["groups"][0]["fields"][0]["hnt"] = "Oops"
    (tmp_path / "pilot.json").write_text(json.dumps(definition), "utf-8")
    with pytest.raises(ValidationError, match="hnt"):
        load_definitions(tmp_path)


def test_a_folder_without_agreements_is_an_error(tmp_path: Path):
    with pytest.raises(RuntimeError, match="no agreements"):
        load_definitions(tmp_path)


@pytest.mark.parametrize(
    ("text", "id"),
    [
        ("We need an NDA with Acme", "mutual-nda"),
        ("A Design Partner Agreement, please", "design-partner"),
        ("two partnership agreements", "partnership"),
        ("a proof-of-concept for a customer", "pilot"),
        ("Is it a DPA or a BAA?", None),
        ("an employment contract", None),
        ("they will spa for ndas", "mutual-nda"),
        ("agenda", None),
    ],
)
def test_an_agreement_is_found_by_its_name(text: str, id: str | None):
    named = find_named(text, DEFINITIONS)
    assert (named.id if named else None) == id


def test_every_alias_names_its_own_agreement():
    for definition in DEFINITIONS.values():
        for alias in [definition.name, *definition.aliases]:
            assert find_named(f"I want a {alias}.", DEFINITIONS) is definition, alias

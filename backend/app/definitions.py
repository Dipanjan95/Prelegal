"""What Prelegal asks about each kind of agreement, from the documents directory."""

import re
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Strict(BaseModel):
    # A misspelled property stops the app from starting.
    model_config = ConfigDict(extra="forbid")


class Condition(Strict):
    """The field only applies if another one has a value, or this value."""

    field: str
    is_: str | None = Field(default=None, alias="is")


class OpenEnded(Strict):
    value: str
    label: str
    words: str


class AgreementField(Strict):
    """A detail of an agreement. frontend/lib/definitions.ts explains the properties."""

    id: str
    label: str
    type: Literal["text", "long", "address", "wording", "date", "choice", "term"]
    need: Literal["required", "decide", "optional"]
    hint: str = ""
    help: str = ""
    default: str = ""
    options: list[str] = []
    if_none: str = Field(default="", alias="ifNone")
    none_prints: str = Field(default="", alias="nonePrints")
    # The starts of words that users say when they mean this field. They show which
    # field a user is saying "none" to.
    keywords: list[str] = []
    when: Condition | None = None
    years: str | None = None
    open_ended: OpenEnded | None = Field(default=None, alias="openEnded")
    terms: list[str] = []


class Party(Strict):
    role: str
    who: str


class Group(Strict):
    title: str
    fields: list[AgreementField]


class Definition(Strict):
    id: str
    name: str
    template: str
    aliases: list[str]
    summary: str
    page_title: str = Field(alias="pageTitle")
    intro: str
    parties: tuple[Party, Party]
    address_label: str | None = Field(alias="addressLabel")
    groups: list[Group]

    def fields(self) -> dict[str, AgreementField]:
        """Every field by its id, including those of the two parties."""
        fields = [field for group in self.groups for field in group.fields]
        for number, party in enumerate(self.parties, start=1):
            fields += self._party_fields(f"party{number}", party)
        return {field.id: field for field in fields}

    def input_ids(self) -> set[str]:
        """The ids of everything that the user can fill in, including years of a term."""
        fields = self.fields()
        return set(fields) | {field.years for field in fields.values() if field.years}

    def _party_fields(self, id: str, party: Party) -> list[AgreementField]:
        # frontend/lib/definitions.ts makes the same fields.
        def field(part: str, label: str, need: str, hint: str, type: str = "text"):
            return AgreementField(
                id=f"{id}{part}", label=f"{party.role} {label}", type=type, need=need, hint=hint
            )

        fields = [
            field("Company", "company", "required", party.who),
            field("Name", "name", "required", "The person signing"),
            field("Title", "title", "optional", "The job title of the person signing"),
        ]
        if self.address_label:
            hint = "Email or postal address for formal notices"
            label = self.address_label.lower()
            fields.append(field("Address", label, "required", hint, "address"))
        return fields


Definitions = dict[str, Definition]


def load_definitions(directory: Path) -> Definitions:
    """Reads every definition, by its id. Raises an error if one isn't valid."""
    files = sorted(directory.glob("*.json"))
    if not files:
        raise RuntimeError(f"There are no agreements in {directory}")
    definitions = [Definition.model_validate_json(file.read_bytes()) for file in files]
    return {definition.id: definition for definition in definitions}


def normalize(text: str) -> str:
    """The words of a text, without the case and punctuation."""
    return " ".join(re.findall(r"\w+", text.casefold()))


def find_named(text: str, definitions: Definitions) -> Definition | None:
    """Finds the agreement that a message names, if it names exactly one."""
    text = normalize(text)
    aliases = [
        (normalize(alias), definition.id)
        for definition in definitions.values()
        for alias in definition.aliases
    ]
    named = set()
    # Longer names go first, because "design partner agreement" also contains
    # "partner agreement".
    for alias, id in sorted(aliases, key=lambda pair: -len(pair[0])):
        text, count = re.subn(rf"\b{alias}s?\b", "|", text)
        if count:
            named.add(id)
    return definitions[named.pop()] if len(named) == 1 else None

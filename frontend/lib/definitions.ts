/**
 * What Prelegal asks about each kind of agreement. The definitions are JSON files in
 * the repo's documents directory. The backend reads them too, in definitions.py.
 */
export type Definition = {
  /** The same as the name of the file. */
  id: string;
  /** The same as in catalog.json. */
  name: string;
  /** The file with the standard terms, in the templates directory. */
  template: string;
  /** Other names for the agreement, which the backend looks for in messages. */
  aliases: string[];
  summary: string;
  /** What the terms call the page that Prelegal makes, such as "Order Form". */
  pageTitle: string;
  intro: string;
  parties: [Party, Party];
  /** What the terms call the address for notices, if they need one. */
  addressLabel: string | null;
  groups: { title: string; fields: Field[] }[];
};

export type Party = { role: string; who: string };

export type Field = {
  id: string;
  label: string;
  /** "wording" is legal text, which the AI can't write for the user. */
  type: "text" | "long" | "address" | "wording" | "date" | "choice" | "term";
  /** "decide" needs a value or an explicit "none", because it changes the contract. */
  need: "required" | "decide" | "optional";
  /** What to enter. The form shows it, and the AI uses it to ask. */
  hint?: string;
  /** A longer explanation with an example, for legal wording. */
  help?: string;
  /** A value that Prelegal suggests. "today" is the current date. */
  default?: string;
  /** The answers to a choice. */
  options?: string[];
  /** What it means for the contract if the user says "none". */
  ifNone?: string;
  /** What the cover page says instead of "None". */
  nonePrints?: string;
  /**
   * The starts of words that users say when they mean this field, for a field that
   * can be "none". The backend needs them to accept that answer in the chat.
   */
  keywords?: string[];
  /** The names that the standard terms have for this field, which the tests check. */
  terms?: string[];
  /** The field only applies if another one has a value, or this value. */
  when?: { field: string; is?: string };
  /** For a term: the field that holds the number of years. */
  years?: string;
  openEnded?: { value: string; label: string; words: string };
};

export type Values = Record<string, string>;

/**
 * The value of a field for which the user has chosen "none". It isn't the word
 * itself, because that can be the start of an answer: "none of the data may…".
 * The backend uses the same value.
 */
export const NONE = "::none::";

/** Whether a value says that there is something, and isn't "none" typed by hand. */
export function isGiven(value: string | undefined): boolean {
  const text = value?.trim() ?? "";
  return text !== "" && text !== NONE && !isTypedNone(text);
}

export function isTypedNone(value: string): boolean {
  return /^none\.?$/i.test(value.trim());
}

export function partyFields({ parties, addressLabel }: Definition, index: 0 | 1): Field[] {
  const { role, who } = parties[index];
  const id = `party${index + 1}`;
  const fields: Field[] = [
    { id: `${id}Company`, label: `${role} company`, type: "text", need: "required", hint: who },
    { id: `${id}Name`, label: `${role} name`, type: "text", need: "required", hint: "The person signing" },
    { id: `${id}Title`, label: `${role} title`, type: "text", need: "optional", hint: "The job title of the person signing" },
  ];
  if (addressLabel) {
    fields.push({
      id: `${id}Address`,
      label: `${role} ${addressLabel.toLowerCase()}`,
      type: "address",
      need: "required",
      hint: "Email or postal address for formal notices",
    });
  }
  return fields;
}

/** Every field of an agreement, in the order of the form. */
export function fieldsOf(definition: Definition): Field[] {
  return [
    ...definition.groups.flatMap((group) => group.fields),
    ...partyFields(definition, 0),
    ...partyFields(definition, 1),
  ];
}

/** The fields that apply, given the values so far. */
export function activeFields(definition: Definition, values: Values): Field[] {
  const fields = fieldsOf(definition);
  return fields.filter((field) => isActive(field, fields, values));
}

export function isActive({ when }: Field, fields: Field[], values: Values): boolean {
  if (!when) return true;
  const other = fields.find((field) => field.id === when.field);
  if (!other || !isActive(other, fields, values)) return false;
  return when.is ? values[when.field] === when.is : isGiven(values[when.field]);
}

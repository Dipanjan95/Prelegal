import {
  activeFields,
  fieldsOf,
  isTypedNone,
  type Definition,
  type Field,
  type Values,
} from "./definitions";

/** Messages about values that can't be used, by the id of their input. */
export type Errors = Record<string, string>;

const MAX_LENGTHS: Record<Field["type"], number> = {
  text: 200,
  address: 200,
  date: 200,
  choice: 200,
  term: 200,
  long: 1000,
  wording: 5000,
};

/** Keeps the row for an address shorter than a page of the PDF. */
const MAX_ADDRESS_LINES = 10;

/** The values that the definition suggests. */
export function initialValues(definition: Definition, today: string): Values {
  const values: Values = {};
  for (const field of fieldsOf(definition)) {
    values[field.id] = field.default === "today" ? today : (field.default ?? "");
    if (field.years) values[field.years] = "1";
  }
  return values;
}

/**
 * Tidies pasted text: composes accents, and turns unusual spaces and line breaks
 * into ordinary ones. Other invisible characters are dropped, because the user
 * could not see which ones to delete.
 */
export function cleanText(value: string): string {
  return value
    .normalize("NFC")
    .replace(/\r\n?|[\v\f\u0085\u2028\u2029]/g, "\n")
    .replace(/[\t\p{Zs}]/gu, " ")
    .replace(/(?!\n)[\p{Cc}\p{Cf}]/gu, "")
    .trim();
}

/**
 * Characters that Noto Sans can draw and that can still be copied and searched
 * in the PDF. The exceptions have glyphs, but react-pdf writes the wrong text
 * for them, which also corrupts ordinary letters elsewhere in the document.
 * tests/pdf.test.tsx checks every character allowed here.
 */
const PRINTABLE =
  /^[\n\u0020-\u007e\u00a1-\u024f\u0370-\u03e1\u03f0-\u03ff\u0400-\u0482\u048a-\u052f\u1e00-\u1fff\u2010-\u2027\u2030-\u2044\u20a0-\u20bf\u2116\u2122]$/;
const NOT_PRINTABLE = "µǹḿṃṅṣẹịọụ";

export function isPrintable(character: string): boolean {
  return PRINTABLE.test(character) && !NOT_PRINTABLE.includes(character);
}

/** Formats a year count, such as "1 year". */
export function formatYears(count: string): string {
  return count === "1" ? "1 year" : `${count} years`;
}

/** Formats a date input's value ("2026-12-29") as "December 29, 2026". */
export function formatDate(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  });
}

/** Whether a year count is a whole number from 1 to 99. */
export function isYearCount(value: string): boolean {
  return /^[1-9]\d?$/.test(value);
}

/**
 * Whether a date input's value is in this century. Browsers accept years such as
 * 20266 or 0026, which are easy to type by mistake.
 */
export function isDate(value: string): boolean {
  return /^20\d\d-\d\d-\d\d$/.test(value);
}

/** Finds text that cannot go in the agreement. Worth showing while the user types. */
export function findTextErrors(definition: Definition, values: Values): Errors {
  const errors: Errors = {};
  for (const field of activeFields(definition, values)) {
    const error = textError(field, cleanText(values[field.id] ?? ""));
    if (error) errors[field.id] = `${field.label} ${error}`;
  }
  return errors;
}

/** Finds everything that must be fixed before the agreement can be downloaded. */
export function validate(definition: Definition, values: Values): Errors {
  const errors: Errors = {};
  for (const field of activeFields(definition, values)) {
    const value = cleanText(values[field.id] ?? "");
    const error = textError(field, value) ?? incompleteError(field, value);
    if (error) errors[field.id] = `${field.label} ${error}`;

    if (needsYears(field, values)) {
      errors[field.years!] = `${field.label} in years must be a whole number from 1 to 99`;
    }
  }
  return errors;
}

/** The fields that still need a value from the user, starting with the companies. */
export function neededFields(definition: Definition, values: Values): Field[] {
  const needed = activeFields(definition, values).filter(
    (field) =>
      incompleteError(field, cleanText(values[field.id] ?? "")) || needsYears(field, values),
  );
  const isCompany = (field: Field) => /^party\dCompany$/.test(field.id);
  return [...needed.filter(isCompany), ...needed.filter((field) => !isCompany(field))];
}

/** Whether a field is a fixed term that still needs a usable number of years. */
function needsYears(field: Field, values: Values): boolean {
  if (!field.years || cleanText(values[field.id] ?? "") !== "fixed") return false;
  return !isYearCount(cleanText(values[field.years] ?? ""));
}

function textError(field: Field, value: string): string | undefined {
  const unprintable = new Set([...value].filter((c) => !isPrintable(c)));
  if (unprintable.size > 0) {
    const list = [...unprintable].slice(0, 5).join(" ");
    return `has characters the PDF can’t show: ${list}`;
  }

  const maxLength = MAX_LENGTHS[field.type];
  if (value.length > maxLength) {
    const length = value.length.toLocaleString("en-US");
    const limit = maxLength.toLocaleString("en-US");
    return `is too long: it has ${length} characters and the limit is ${limit}`;
  }

  if (field.type === "address" && value.split("\n").length > MAX_ADDRESS_LINES) {
    return `can have up to ${MAX_ADDRESS_LINES} lines`;
  }
}

function incompleteError(field: Field, value: string): string | undefined {
  if (field.need === "optional") return;
  if (field.need === "decide") {
    return value && !isTypedNone(value) ? undefined : "needs a value. If there is none, tick “None”";
  }
  if (!value || isTypedNone(value)) return "is required";
  if (field.type === "date" && !isDate(value)) return "must be between 2000 and 2099";
}

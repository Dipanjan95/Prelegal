/** Every value the user enters, with the name used for it in messages. */
export const FIELD_LABELS = {
  purpose: "Purpose",
  effectiveDate: "Effective date",
  mndaTerm: "MNDA term",
  mndaTermYears: "MNDA term in years",
  confidentialityTerm: "Term of confidentiality",
  confidentialityYears: "Term of confidentiality in years",
  governingLaw: "Governing law",
  jurisdiction: "Jurisdiction",
  modifications: "MNDA modifications",
  party1Company: "Party 1 company",
  party1Name: "Party 1 name",
  party1Title: "Party 1 title",
  party1Address: "Party 1 notice address",
  party2Company: "Party 2 company",
  party2Name: "Party 2 name",
  party2Title: "Party 2 title",
  party2Address: "Party 2 notice address",
};

export type FieldId = keyof typeof FIELD_LABELS;
export type NdaValues = Record<FieldId, string>;
export type FieldErrors = Partial<Record<FieldId, string>>;

const FIELD_IDS = Object.keys(FIELD_LABELS) as FieldId[];

const OPTIONAL_FIELDS: FieldId[] = [
  "modifications",
  "party1Title",
  "party2Title",
];

/** The fields that hold a number of years, and the term each belongs to. */
const YEAR_FIELDS: Partial<Record<FieldId, FieldId>> = {
  mndaTermYears: "mndaTerm",
  confidentialityYears: "confidentialityTerm",
};

const DEFAULT_MAX_LENGTH = 200;
const MAX_LENGTHS: Partial<Record<FieldId, number>> = {
  purpose: 1000,
  modifications: 5000,
};

/** Keeps the row for a notice address shorter than a page of the PDF. */
const MAX_ADDRESS_LINES = 10;

export const SUGGESTED_PURPOSE =
  "Evaluating whether to enter into a business relationship with the other party.";

/** The values suggested by the template. The effective date defaults to today. */
export const INITIAL_VALUES: NdaValues = {
  purpose: SUGGESTED_PURPOSE,
  effectiveDate: "",
  mndaTerm: "fixed",
  mndaTermYears: "1",
  confidentialityTerm: "fixed",
  confidentialityYears: "1",
  governingLaw: "",
  jurisdiction: "",
  modifications: "",
  party1Company: "",
  party1Name: "",
  party1Title: "",
  party1Address: "",
  party2Company: "",
  party2Name: "",
  party2Title: "",
  party2Address: "",
};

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

export function isYearField(field: FieldId): boolean {
  return field in YEAR_FIELDS;
}

/** The term that a year count belongs to, or the field itself. */
export function termOf(field: FieldId): FieldId {
  return YEAR_FIELDS[field] ?? field;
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
export function isEffectiveDate(value: string): boolean {
  return /^20\d\d-\d\d-\d\d$/.test(value);
}

/** Year counts only matter while the matching fixed term is chosen. */
export function isInUse(field: FieldId, values: NdaValues): boolean {
  const term = YEAR_FIELDS[field];
  return !term || values[term] === "fixed";
}

/** Finds text that cannot go in the NDA. Worth showing while the user types. */
export function findTextErrors(values: NdaValues): FieldErrors {
  return collectErrors(values, textError);
}

/** Finds everything that must be fixed before the NDA can be downloaded. */
export function validate(values: NdaValues): FieldErrors {
  return collectErrors(
    values,
    (field, value) => textError(field, value) ?? incompleteError(field, value),
  );
}

type Check = (field: FieldId, value: string) => string | undefined;

function collectErrors(values: NdaValues, check: Check): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of FIELD_IDS) {
    if (!isInUse(field, values)) continue;
    const error = check(field, cleanText(values[field]));
    if (error) errors[field] = `${FIELD_LABELS[field]} ${error}`;
  }
  return errors;
}

function textError(field: FieldId, value: string): string | undefined {
  const unprintable = new Set([...value].filter((c) => !isPrintable(c)));
  if (unprintable.size > 0) {
    const list = [...unprintable].slice(0, 5).join(" ");
    return `has characters the PDF can’t show: ${list}`;
  }

  const maxLength = MAX_LENGTHS[field] ?? DEFAULT_MAX_LENGTH;
  if (value.length > maxLength) {
    const length = value.length.toLocaleString("en-US");
    const limit = maxLength.toLocaleString("en-US");
    return `is too long: it has ${length} characters and the limit is ${limit}`;
  }

  const isAddress = field === "party1Address" || field === "party2Address";
  if (isAddress && value.split("\n").length > MAX_ADDRESS_LINES) {
    return `can have up to ${MAX_ADDRESS_LINES} lines`;
  }
}

function incompleteError(field: FieldId, value: string): string | undefined {
  if (isYearField(field)) {
    return isYearCount(value) ? undefined : "must be a whole number from 1 to 99";
  }
  if (!value) return OPTIONAL_FIELDS.includes(field) ? undefined : "is required";
  if (field === "effectiveDate" && !isEffectiveDate(value)) {
    return "must be between 2000 and 2099";
  }
}

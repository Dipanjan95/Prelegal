import type {
  AgreementDocument,
  Block,
  Inline,
  TemplateBlock,
  TemplateInline,
} from "./document";
import { parseMarkdown } from "./markdown";
import {
  cleanText,
  FIELD_LABELS,
  isEffectiveDate,
  isInUse,
  isYearCount,
  isYearField,
  SUGGESTED_PURPOSE,
  type FieldId,
  type NdaValues,
} from "./nda-values";

export type NdaTemplate = { coverPage: TemplateBlock[]; terms: TemplateBlock[] };

/** Each fill-in on the cover page template, and the blank that replaces it. */
const COVER_PAGE_BLANKS: [original: string, replacement: string][] = [
  [`[${SUGGESTED_PURPOSE}]`, "{{purpose}}"],
  ["[Today’s date]", "{{effectiveDate}}"],
  [
    "- [x]     Expires [1 year(s)] from",
    "- {{mndaTerm=fixed}} Expires {{mndaTermYears}} from",
  ],
  ["- [ ]     Continues until", "- {{mndaTerm=untilTerminated}} Continues until"],
  [
    "- [x]     [1 year(s)] from",
    "- {{confidentialityTerm=fixed}} {{confidentialityYears}} from",
  ],
  ["- [ ]     In perpetuity", "- {{confidentialityTerm=perpetual}} In perpetuity"],
  ["[Fill in state]", "{{governingLaw}}"],
  [
    "[Fill in city or county and state, i.e. “courts located in New Castle, DE”]",
    "{{jurisdiction}}",
  ],
  ["List any modifications to the MNDA", "{{modifications}}"],
  ["| Print Name | | |", "| Print Name | {{party1Name}} | {{party2Name}} |"],
  ["| Title | | |", "| Title | {{party1Title}} | {{party2Title}} |"],
  ["| Company | | |", "| Company | {{party1Company}} | {{party2Company}} |"],
  ["address</label> | | |", "address</label> | {{party1Address}} | {{party2Address}} |"],
];

/** Parses the two template files, checking that every fill-in is accounted for. */
export function parseNdaTemplate(coverPage: string, terms: string): NdaTemplate {
  let source = normalizeLineEndings(coverPage);
  for (const [original, replacement] of COVER_PAGE_BLANKS) {
    if (source.split(original).length !== 2) {
      throw new Error(`Expected the NDA cover page to contain "${original}" once`);
    }
    source = source.replace(original, replacement);
  }

  return {
    coverPage: parseWithoutFillIns(source),
    terms: parseWithoutFillIns(normalizeLineEndings(terms)),
  };
}

/** Rejects any "[fill-in]" still in the text. Links, "[text](url)", are fine. */
function parseWithoutFillIns(source: string): TemplateBlock[] {
  const fillIn = source.match(/\[[^\]]*\](?!\()/);
  if (fillIn) throw new Error(`The NDA has an unknown fill-in: ${fillIn[0]}`);
  return parseMarkdown(source);
}

function normalizeLineEndings(text: string): string {
  return text.replaceAll("\r\n", "\n");
}

export function buildNda(template: NdaTemplate, values: NdaValues): AgreementDocument {
  return {
    title: "Mutual Non-Disclosure Agreement",
    sections: [
      {
        blocks: template.coverPage.map((block) => fillBlock(block, values)),
        // CC BY 4.0 asks for changes to the original to be indicated.
        footnote: "Cover page adapted from the Common Paper template",
      },
      { blocks: template.terms.map((block) => fillBlock(block, values)) },
    ],
  };
}

function fillBlock(block: TemplateBlock, values: NdaValues): Block {
  const fill = (content: TemplateInline[]) =>
    content.map((part) =>
      "blank" in part ? fillBlank(part.blank as FieldId, values) : part,
    );

  if (block.kind === "table") {
    return { ...block, rows: block.rows.map((row) => row.map(fill)) };
  }
  if (block.kind === "option") {
    const { field, value } = block.ticked;
    const ticked = values[field as FieldId] === value;
    return { ...block, ticked, content: fill(block.content) };
  }
  return { ...block, content: fill(block.content) };
}

function fillBlank(field: FieldId, values: NdaValues): Inline {
  const value = cleanText(values[field]);
  const missing = { text: `[${FIELD_LABELS[field]}]`, missing: true };

  if (isYearField(field)) {
    if (!isInUse(field, values)) return { text: "___ year(s)" };
    if (!isYearCount(value)) return missing;
    return { text: value === "1" ? "1 year" : `${value} years` };
  }

  switch (field) {
    case "effectiveDate":
      return isEffectiveDate(value) ? { text: formatDate(value) } : missing;
    case "modifications":
      return { text: value || "None." };
    case "party1Title":
    case "party2Title":
      return { text: value };
    default:
      return value ? { text: value } : missing;
  }
}

/** Formats a date input's value ("2026-12-29") as "December 29, 2026". */
function formatDate(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  });
}

/** Names the download after both companies, using only filename-safe characters. */
export function ndaFileName(values: NdaValues): string {
  const companies = [values.party1Company, values.party2Company].map((company) =>
    cleanText(company)
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .slice(0, 40)
      .replace(/^-|-$/g, ""),
  );
  return `${["Mutual-NDA", ...companies].filter(Boolean).join("-")}.pdf`;
}

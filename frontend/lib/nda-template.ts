import type { Block, TemplateBlock } from "./document";
import { parseMarkdown } from "./markdown";

const SUGGESTED_PURPOSE =
  "Evaluating whether to enter into a business relationship with the other party.";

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

/** Parses the Mutual NDA, checking that every fill-in is accounted for. */
export function parseNda(
  coverPage: string,
  terms: string,
): { coverPage: TemplateBlock[]; terms: Block[] } {
  let source = normalizeLineEndings(coverPage);
  for (const [original, replacement] of COVER_PAGE_BLANKS) {
    if (source.split(original).length !== 2) {
      throw new Error(`Expected the NDA cover page to contain "${original}" once`);
    }
    source = source.replace(original, replacement);
  }

  return {
    coverPage: parseWithoutFillIns(source),
    // The terms have no blanks, because those are only on the cover page.
    terms: parseWithoutFillIns(normalizeLineEndings(terms)) as Block[],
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

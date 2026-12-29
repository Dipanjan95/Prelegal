import type { Block, Inline } from "@/lib/document";
import { INITIAL_VALUES, type NdaValues } from "@/lib/nda-values";

/** The separate texts in a block: one per table cell, or just one. */
export function contentsOf(block: Block): Inline[][] {
  return block.kind === "table" ? block.rows.flat() : [block.content];
}

export function plainText(content: Inline[]): string {
  return content.map((part) => part.text).join("");
}

export const COMPLETE_VALUES: NdaValues = {
  ...INITIAL_VALUES,
  effectiveDate: "2026-12-29",
  mndaTermYears: "2",
  confidentialityYears: "5",
  governingLaw: "Delaware",
  jurisdiction: "New Castle, DE",
  party1Company: "Acme, Inc.",
  party1Name: "Zoë Łukasz",
  party1Title: "CEO",
  party1Address: "legal@acme.example",
  party2Company: "Globex GmbH",
  party2Name: "Дмитрий Иванов",
  party2Title: "",
  party2Address: "1 Main Street\nSpringfield",
};

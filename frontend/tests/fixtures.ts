import { choicesOf, loadDefinitions, loadDocument } from "@/lib/load-documents";
import type { Definition, Values } from "@/lib/definitions";
import { fieldsOf } from "@/lib/definitions";
import type { Block, Inline } from "@/lib/document";
import { initialValues } from "@/lib/values";

/** The separate texts in a block: one per table cell, or just one. */
export function contentsOf(block: Block): Inline[][] {
  if (block.kind === "table") return block.rows.flat();
  if (block.kind === "details") {
    return block.rows.flatMap(({ label, content }) => [[{ text: label }], content]);
  }
  return [block.content];
}

export function plainText(content: Inline[]): string {
  return content.map((part) => part.text).join("");
}

export const definitions = await loadDefinitions();
export const choices = choicesOf(definitions);
const loaded = await Promise.all(definitions.map(({ id }) => loadDocument(id)));

export const templateOf = (id: string) => loaded.find((t) => t.definition.id === id)!;

export const nda = templateOf("mutual-nda");

/** Every value of a finished Mutual NDA. */
export const COMPLETE_VALUES: Values = {
  ...initialValues(nda.definition, "2026-12-29"),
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

/** A value for every field of an agreement, including the ones that can be skipped. */
export function fillIn(definition: Definition): Values {
  const values = initialValues(definition, "2026-12-29");
  for (const field of fieldsOf(definition)) {
    if (field.type === "date") values[field.id] = "2027-01-31";
    else if (field.type === "choice") values[field.id] = field.options![0];
    else if (field.type !== "term") values[field.id] = `The ${field.label} text`;
  }
  return values;
}

/** Everything that was saved during a test, starting with the first. */
export const saves: { id: string; kind: string; edits: Values; startedOn: string }[] =
  [];

/** Accepts documents, as the backend does. */
export function saveResponse(url: string, init?: RequestInit): Response | null {
  if (init?.method !== "PUT") return null;
  saves.push({ id: url.split("/").at(-1)!, ...JSON.parse(init.body as string) });
  return new Response(null, { status: 204 });
}

/** Answers requests for the files with the agreements, as the built site does. */
export function documentResponse(url: string): Response | null {
  const id = url.match(/^\/documents\/(.+)\.json$/)?.[1];
  return id ? Response.json(templateOf(id)) : null;
}

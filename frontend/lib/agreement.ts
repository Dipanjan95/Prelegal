import {
  activeFields,
  fieldsOf,
  isTypedNone,
  NONE,
  type Definition,
  type Field,
  type Values,
} from "./definitions";
import type { AgreementDocument, Block, Inline, TemplateBlock, TemplateInline } from "./document";
import { cleanText, formatDate, formatYears, isDate, isYearCount } from "./values";

/** An agreement that can be filled in. */
export type AgreementTemplate = {
  definition: Definition;
  /** The Mutual NDA's own cover page. Prelegal makes one for the others. */
  coverPage: TemplateBlock[] | null;
  terms: Block[];
};

export function buildAgreement(template: AgreementTemplate, values: Values): AgreementDocument {
  const { definition, coverPage, terms } = template;
  return {
    title: definition.name,
    sections: [
      coverPage
        ? {
            blocks: coverPage.map((block) => fillBlock(block, definition, values)),
            // CC BY 4.0 asks for changes to the original to be indicated.
            footnote: "Cover page adapted from the Common Paper template",
          }
        : {
            blocks: makeCoverPage(definition, values),
            footnote: "Cover page by Prelegal. Standard terms by Common Paper, CC BY 4.0.",
          },
      { blocks: terms },
    ],
  };
}

function makeCoverPage(definition: Definition, values: Values): Block[] {
  const { name, pageTitle, intro, parties, addressLabel, groups } = definition;
  const active = new Set(activeFields(definition, values).map((field) => field.id));
  const text = (content: string): Inline[] => [{ text: content }];
  const party = (index: number, part: string) =>
    describeValue(fieldOf(definition, `party${index + 1}${part}`), values);
  const signatureRow = (label: string, part?: string) => [
    text(label),
    ...parties.map((_, index) => [part ? party(index, part) : { text: "" }]),
  ];

  return [
    { kind: "heading", level: 1, content: text(`${name}: ${pageTitle}`) },
    { kind: "paragraph", content: text(intro) },
    {
      kind: "details",
      rows: parties.map(({ role }, index) => ({
        label: role,
        content: [party(index, "Company")],
      })),
    },
    ...groups.flatMap(({ title, fields }): Block[] => {
      const rows = fields
        .filter((field) => active.has(field.id))
        .filter((field) => field.need !== "optional" || cleanText(values[field.id]))
        .map((field) => ({ label: field.label, content: [describeValue(field, values)] }));
      if (rows.length === 0) return [];
      return [
        { kind: "heading", level: 3, content: text(title) },
        { kind: "details", rows },
      ];
    }),
    {
      kind: "paragraph",
      content: text(`By signing this ${pageTitle}, each party agrees to the terms above and to the Standard Terms.`),
    },
    {
      kind: "table",
      rows: [
        [text(""), ...parties.map(({ role }) => text(role.toUpperCase()))],
        signatureRow("Signature"),
        signatureRow("Print Name", "Name"),
        signatureRow("Title", "Title"),
        signatureRow("Company", "Company"),
        ...(addressLabel ? [signatureRow(addressLabel, "Address")] : []),
        signatureRow("Date"),
      ],
    },
  ];
}

/** Puts the values into the cover page of the Mutual NDA. */
function fillBlock(block: TemplateBlock, definition: Definition, values: Values): Block {
  const fill = (content: TemplateInline[]) =>
    content.map((part) => ("blank" in part ? fillBlank(part.blank, definition, values) : part));

  switch (block.kind) {
    case "table":
      return { ...block, rows: block.rows.map((row) => row.map(fill)) };
    case "details":
      return { ...block, rows: block.rows.map((row) => ({ ...row, content: fill(row.content) })) };
    case "option": {
      const { field, value } = block.ticked;
      return { ...block, ticked: values[field] === value, content: fill(block.content) };
    }
    default:
      return { ...block, content: fill(block.content) };
  }
}

function fillBlank(id: string, definition: Definition, values: Values): Inline {
  const term = fieldsOf(definition).find((field) => field.years === id);
  if (term) {
    const count = cleanText(values[id]);
    if (values[term.id] !== "fixed") return { text: "___ year(s)" };
    if (!isYearCount(count)) return missing(`${term.label} in years`);
    return { text: formatYears(count) };
  }

  const field = fieldOf(definition, id);
  // The template prints this for the one optional field that isn't in the table.
  if (field.type === "wording" && !cleanText(values[id])) return { text: "None." };
  return describeValue(field, values);
}

/** The text for a field's value, or a blank if the user still has to give it. */
function describeValue(field: Field, values: Values): Inline {
  const value = cleanText(values[field.id] ?? "");
  if (field.need === "decide" && value === NONE) return { text: field.nonePrints ?? "None" };
  if (field.need === "optional") return { text: value };
  if (!value || isTypedNone(value)) return missing(field.label);
  if (field.type === "date") {
    return isDate(value) ? { text: formatDate(value) } : missing(field.label);
  }
  return { text: value };
}

function missing(label: string): Inline {
  return { text: `[${label}]`, missing: true };
}

export function fieldOf(definition: Definition, id: string): Field {
  const field = fieldsOf(definition).find((field) => field.id === id);
  if (!field) throw new Error(`The ${definition.name} has no field "${id}"`);
  return field;
}

/** Names the download after both companies, using only filename-safe characters. */
export function fileName(definition: Definition, values: Values): string {
  const name = definition.name.replace("Mutual Non-Disclosure Agreement", "Mutual NDA");
  const parts = [name, values.party1Company, values.party2Company].map((part) =>
    cleanText(part)
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .slice(0, 40)
      .replace(/^-|-$/g, ""),
  );
  return `${parts.filter(Boolean).join("-")}.pdf`;
}

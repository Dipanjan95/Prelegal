/** A run of text. `missing` marks a blank that has not been filled in yet. */
export type Inline = {
  text: string;
  bold?: boolean;
  hint?: boolean;
  href?: string;
  missing?: boolean;
  /** A term whose meaning is given on the cover page. */
  variable?: boolean;
};

/** A blank in a template, to be replaced by the value of the named field. */
export type Blank = { blank: string };

/** The form choice that ticks an option in a template. */
export type Choice = { field: string; value: string };

/** One piece of an agreement. `Block` alone is a piece of a finished one. */
export type Block<Content = Inline, Ticked = boolean> =
  | { kind: "heading"; level: 1 | 2 | 3; content: Content[] }
  | { kind: "paragraph"; content: Content[] }
  | { kind: "clause"; label: string; depth: number; content: Content[] }
  | { kind: "details"; rows: { label: string; content: Content[] }[] }
  | { kind: "option"; ticked: Ticked; content: Content[] }
  | { kind: "table"; rows: Content[][][] };

/** A piece of a template, which can hold blanks and options not yet ticked. */
export type TemplateInline = Inline | Blank;
export type TemplateBlock = Block<TemplateInline, Choice>;

/** A finished document. Each section starts on a new page. */
export type AgreementDocument = { title: string; sections: Section[] };
export type Section = { blocks: Block[]; footnote?: string };

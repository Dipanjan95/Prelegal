import type { Block, Inline } from "./document";

/** The spans around words that the cover page defines, such as "Governing Law". */
const VARIABLE =
  /^<span class="(?:coverpage|keyterms|orderform|sow|businessterms)_link"(?: id="[^"]*")?>$/;
/** The spans around titles, which are bold. */
const TITLE = /^<span class="header_[23]"(?: id="[^"]*")?>$/;
/** The target of a link within the page. It has no meaning in a document. */
const ANCHOR = /^<span id="[^"]*">$/;

const MARKUP = /(\*\*|<[^>]*>|\[[^\]]+\]\(https:\/\/[^)]+\))/;
const ITEM = /^((?: {4})*)(\w+)\. +(.+)$/;

/**
 * Parses a file of standard terms: a title and a numbered list of up to four
 * levels. Anything else throws, so that a template change fails the build instead
 * of quietly producing a wrong agreement.
 */
export function parseTerms(source: string): Block[] {
  const blocks: Block[] = [];
  const counts: number[] = [];
  for (const line of source.replaceAll("\r\n", "\n").split("\n")) {
    if (!line.trim()) continue;

    const title = line.match(/^# (.+)$/);
    if (title) {
      blocks.push({ kind: "heading", level: 1, content: parseText(title[1]) });
      continue;
    }

    const item = line.match(ITEM);
    if (!item) throw unsupported(line);
    const [, indent, marker, text] = item;
    const depth = indent.length / 4;
    if (depth > counts.length) throw unsupported(line);
    counts.length = depth + 1;
    counts[depth] = (counts[depth] ?? 0) + 1;
    if (marker !== MARKERS[depth]?.(counts[depth])) throw unsupported(line);

    // The first level has only a title, so it is bold even without its span.
    const content = parseText(depth === 0 && !/[.<]/.test(text) ? `**${text}**` : text);
    blocks.push({ kind: "clause", label: labelOf(counts), depth, content });
  }
  return blocks;
}

const letter = (count: number) => String.fromCharCode(96 + count);
const roman = (count: number) =>
  ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"][count - 1];
const MARKERS = [String, String, letter, roman];

/** Numbers a clause the way the terms refer to it, such as "Section 10.6(a)". */
function labelOf(counts: number[]): string {
  switch (counts.length) {
    case 1:
      return `${counts[0]}.`;
    case 2:
      return `${counts[0]}.${counts[1]}`;
    case 3:
      return `(${letter(counts[2])})`;
    default:
      return `(${roman(counts[3])})`;
  }
}

function parseText(source: string): Inline[] {
  const content: Inline[] = [];
  const openSpans: ("variable" | "title" | "anchor")[] = [];
  let isBold = false;

  for (const token of source.trim().split(MARKUP)) {
    const link = token.match(/^(?:\[([^\]]+)\]\((.+)\)|<(https:\/\/.+)>)$/);
    if (token === "**") isBold = !isBold;
    else if (VARIABLE.test(token)) openSpans.push("variable");
    else if (TITLE.test(token)) openSpans.push("title");
    else if (ANCHOR.test(token)) openSpans.push("anchor");
    else if (token === "</span>") {
      if (!openSpans.pop()) throw unsupported(source);
    } else if (link) {
      content.push({ text: link[1] ?? link[3], href: link[2] ?? link[3] });
    } else if (/[<>]|\]\(/.test(token)) {
      throw unsupported(source);
    } else if (token) {
      addText(content, {
        text: token.replace(/ {2,}/g, " "),
        ...((isBold || openSpans.includes("title")) && { bold: true }),
        ...(openSpans.includes("variable") && { variable: true }),
      });
    }
  }
  if (isBold || openSpans.length > 0) throw unsupported(source);
  return content;
}

/** Joins text that looks the same, so that lines cannot break between the pieces. */
function addText(content: Inline[], part: Inline) {
  const previous = content.at(-1);
  const looksTheSame =
    previous &&
    !previous.href &&
    previous.bold === part.bold &&
    previous.variable === part.variable;
  if (looksTheSame) previous.text += part.text;
  else content.push(part);
}

function unsupported(source: string) {
  return new Error(`Unsupported text in the standard terms: ${source.slice(0, 80)}`);
}

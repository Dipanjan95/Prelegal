import type { Inline, TemplateBlock, TemplateInline } from "./document";

const INLINE_MARKUP = new RegExp(
  [
    /\*\*(?<bold>.+?)\*\*/,
    /\[(?<link>[^\]]+)\]\((?<href>https:\/\/[^)]+)\)/,
    /\{\{(?<blank>\w+)\}\}/,
    /<label>(?<hint>.+?)<\/label>/,
    /<span class="coverpage_link">(?<term>.+?)<\/span>/,
  ]
    .map((pattern) => pattern.source)
    .join("|"),
  "g",
);

/**
 * Parses the small subset of markdown used by the NDA templates. Anything else
 * throws, so that a template change fails the build instead of quietly
 * producing a wrong agreement.
 */
export function parseMarkdown(source: string): TemplateBlock[] {
  return source.trim().split(/\n{2,}/).flatMap(parseChunk);
}

function parseChunk(chunk: string): TemplateBlock[] {
  if (chunk.startsWith("- ")) return chunk.split("\n").map(parseOption);
  if (chunk.startsWith("|")) return [parseTable(chunk)];
  if (chunk.includes("\n")) throw unsupported(chunk);

  const heading = chunk.match(/^(#{1,3}) (.+)$/);
  if (heading) {
    const level = heading[1].length as 1 | 2 | 3;
    return [{ kind: "heading", level, content: parseInline(heading[2]) }];
  }

  const clause = chunk.match(/^(\d+)\. (.+)$/);
  if (clause) {
    const label = `${clause[1]}.`;
    return [{ kind: "clause", label, depth: 0, content: parseInline(clause[2]) }];
  }

  return [{ kind: "paragraph", content: parseInline(chunk) }];
}

function parseOption(line: string): TemplateBlock {
  const option = line.match(/^- \{\{(\w+)=(\w+)\}\} +(.+)$/);
  if (!option) throw unsupported(line);
  const [, field, value, content] = option;
  return { kind: "option", ticked: { field, value }, content: parseInline(content) };
}

function parseTable(chunk: string): TemplateBlock {
  const rows = chunk
    .split("\n")
    .filter((line) => !/^[|:\s-]+$/.test(line))
    .map((line) => line.split("|").slice(1, -1))
    .map((cells) => cells.map((cell) => parseInline(cell.trim())));
  return { kind: "table", rows };
}

function parseInline(source: string): TemplateInline[] {
  const content: TemplateInline[] = [];
  const addText = (text: string) => {
    if (/\*\*|[<>{}]|\]\(/.test(text)) throw unsupported(text);
    if (!text) return;
    // Join neighbouring text, so that lines cannot break between the pieces.
    const previous = content.at(-1);
    if (previous && isPlainText(previous)) previous.text += text;
    else content.push({ text });
  };

  let end = 0;
  for (const match of source.matchAll(INLINE_MARKUP)) {
    const { bold, link, href, blank, hint, term } = match.groups!;
    addText(source.slice(end, match.index));
    if (bold) content.push({ text: bold, bold: true });
    else if (link) content.push({ text: link, href });
    else if (blank) content.push({ blank });
    else if (hint) content.push({ text: hint, hint: true });
    else addText(term);
    end = match.index + match[0].length;
  }
  addText(source.slice(end));
  return content;
}

function isPlainText(part: TemplateInline): part is Inline {
  return "text" in part && Object.keys(part).length === 1;
}

function unsupported(source: string) {
  return new Error(`Unsupported markdown in template: ${source.slice(0, 80)}`);
}

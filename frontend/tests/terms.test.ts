import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { Block } from "@/lib/document";
import { parseTerms } from "@/lib/terms";
import { isPrintable } from "@/lib/values";
import { plainText } from "./fixtures";

const files = readdirSync("../templates").filter(
  (file) => file.endsWith(".md") && !file.startsWith("Mutual-NDA"),
);

type Clause = Extract<Block, { kind: "clause" }>;

/** Each clause with its full number, such as "10.6(a)". */
function numbered(blocks: Block[]) {
  const path: string[] = [];
  return blocks
    .filter((block): block is Clause => block.kind === "clause")
    .map((clause) => {
      path.length = clause.depth;
      path[clause.depth] = clause.label.replace(/\.$/, "");
      return { ...clause, number: path.slice(clause.depth === 0 ? 0 : 1).join("") };
    });
}

test("there are ten files of standard terms", () => expect(files).toHaveLength(10));

describe.each(files)("%s", (file) => {
  const source = readFileSync(`../templates/${file}`, "utf8").replaceAll("\r\n", "\n");
  const blocks = parseTerms(source);
  const clauses = numbered(blocks);

  test("keeps the template's wording exactly", () => {
    const original = source
      .replace(/<(https:[^>]+)>/g, "$1")
      .replace(/<[^>]*>|\*\*/g, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/^(# | *\w+\. +)/gm, "")
      .replace(/ {2,}/g, " ")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const texts = blocks.map((b) => ("content" in b ? plainText(b.content).trim() : ""));
    expect(texts).toEqual(original);
  });

  test("numbers its clauses as the template does", () => {
    const ids = [...source.matchAll(/id="(\d+(?:\.\d+)?(?:\.[a-z])?)"/g)].map((m) => m[1]);
    const numbers = new Set(clauses.map(({ number }) => number));
    for (const id of ids) expect(numbers).toContain(id.replace(/\.([a-z])$/, "($1)"));
  });

  test("has a clause for every section that it refers to", () => {
    const text = clauses
      .map(({ content }) => plainText(content))
      .join("\n")
      // Leave out laws and other documents.
      .replace(/(?:FAR|CFR|DFARS)[^.]*|Sections? [^.]*of the UK Addendum/g, "");
    const references = [
      ...text.matchAll(/Sections? (\d+(?:\.\d+)?)(?![\dA-Z])(\([a-z]\))?/g),
      ...text.matchAll(/(?:,|and|or) (\d+\.\d+)(\([a-z]\))? \([A-Z]/g),
    ];
    for (const [reference, number, point = ""] of references) {
      const clause = clauses.find((c) => c.number === number);
      // Some points, such as (c), are part of a clause's text.
      const hasPoint =
        clauses.some((c) => c.number === number + point) ||
        (clause && plainText(clause.content).includes(point));
      expect(hasPoint, reference).toBe(true);
    }
  });

  test("has only characters that the PDF can show", () => {
    const text = JSON.stringify(blocks.map((b) => ("content" in b ? plainText(b.content) : "")));
    expect([...new Set(text)].filter((c) => !isPrintable(c))).toEqual([]);
  });

  test("highlights the words that the cover page defines", () => {
    const marked = [...source.matchAll(/_link"[^>]*>([^<]+)</g)].map((m) => m[1]);
    const highlighted = blocks.flatMap((b) =>
      "content" in b ? b.content.filter((p) => p.variable).map((p) => p.text) : [],
    );
    expect(highlighted.join("|")).toBe(marked.join("|"));
  });
});

test.each([
  ["text outside the list", "Hello"],
  ["a skipped level", "1. One\n        a. Deep"],
  ["a number out of order", "1. One\n3. Three"],
  ["an unknown span", '1. <span class="mystery">One</span>'],
  ["an unclosed span", '1. <span class="header_2">One'],
  ["unclosed bold", "1. **One"],
])("%s is rejected", (_, source) => {
  expect(() => parseTerms(source)).toThrow("Unsupported text");
});

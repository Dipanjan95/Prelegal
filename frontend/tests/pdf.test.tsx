import { renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { expect, test } from "vitest";
import type { AgreementDocument } from "@/lib/document";
import { loadNdaTemplate } from "@/lib/load-nda-template";
import { buildNda } from "@/lib/nda-document";
import { cleanText, isPrintable, validate } from "@/lib/nda-values";
import { AgreementPdf } from "@/pdf/AgreementPdf";
import { registerFonts } from "@/pdf/fonts";
import { COMPLETE_VALUES, contentsOf, plainText } from "./fixtures";

registerFonts("public/fonts");
const template = await loadNdaTemplate();

type Line = { text: string; y: number };

/** Renders the PDF and returns the positioned text of each page. */
async function pdfLines(agreement: AgreementDocument): Promise<Line[][]> {
  const buffer = await renderToBuffer(<AgreementPdf agreement={agreement} />);
  const loading = getDocument({ data: new Uint8Array(buffer), verbosity: 0 });
  const file = await loading.promise;
  const pages: Line[][] = [];
  for (let number = 1; number <= file.numPages; number++) {
    const { items } = await (await file.getPage(number)).getTextContent();
    pages.push(items.flatMap((i) => ("str" in i ? [{ text: i.str, y: i.transform[5] }] : [])));
  }
  await loading.destroy();
  return pages;
}

/** Returns the text of each page, as a PDF reader sees it. */
async function pdfPages(agreement: AgreementDocument): Promise<string[]> {
  const pages = await pdfLines(agreement);
  return pages.map((lines) => lines.map((line) => line.text).join(""));
}

const withoutSpaces = (text: string) => text.replace(/\s+/g, "");

/** Every separate text that the PDF should show, without spaces. */
function expectedText({ sections }: AgreementDocument): string[] {
  const contents = sections.flatMap(({ blocks }) => blocks.flatMap(contentsOf));
  return contents.map((content) => withoutSpaces(plainText(content)));
}

test("the PDF contains the whole agreement, with the terms on a new page", async () => {
  const agreement = buildNda(template, COMPLETE_VALUES);
  const pages = await pdfPages(agreement);
  const body = withoutSpaces(pages.join(""));
  for (const text of expectedText(agreement)) expect(body).toContain(text);

  const termsPage = pages.findIndex((page) => page.includes("Standard Terms1."));
  expect(termsPage).toBeGreaterThan(0);
  expect(withoutSpaces(pages[termsPage]).startsWith("StandardTerms")).toBe(true);
  pages.forEach((page, i) => expect(page).toContain(`Page ${i + 1} of ${pages.length}`));

  const adapted = pages.map((page) => page.includes("Cover page adapted from the Common Paper template"));
  expect(adapted).toEqual(pages.map((_, i) => i < termsPage));
});

test("the longest details allowed all stay on the page", async () => {
  const wide = "W".repeat(200);
  const address = ["W".repeat(181), ..."123456789"].join("\n");
  const values = {
    ...COMPLETE_VALUES,
    party1Company: wide, party1Name: wide, party1Title: wide, party1Address: address,
  };
  expect(validate(values)).toEqual({});

  const agreement = buildNda(template, values);
  const pages = await pdfLines(agreement);
  const printed = withoutSpaces(pages.flat().map((line) => line.text).join(""));
  for (const text of expectedText(agreement)) expect(printed).toContain(text);

  // Everything except the footer, which is 8pt text about 30pt from the bottom.
  const body = pages.flat().filter((line) => line.text.trim() && !/^Page |^Cover page adapted/.test(line.text));
  expect(Math.min(...body.map((line) => line.y))).toBeGreaterThan(60);
});

test("long addresses wrap without gaining a hyphen", async () => {
  const party1Address = "a.very.long.mailbox.name.for.legal.notices@subdomain.example-company.com";
  const pages = await pdfPages(buildNda(template, { ...COMPLETE_VALUES, party1Address }));
  expect(withoutSpaces(pages[0] + pages[1])).toContain(party1Address);
});

test("long modifications run onto more pages, evenly spaced and complete", async () => {
  const changes = Array.from({ length: 700 }, (_, i) => `Change number ${i + 1}.`);
  const values = { ...COMPLETE_VALUES, modifications: changes.join("\n") };
  const pages = await pdfLines(buildNda(template, values));
  expect(pages.length).toBeGreaterThan(10);

  const found = pages.map((lines) => lines.filter((line) => line.text.startsWith("Change")));
  expect(found.flat().map((line) => line.text)).toEqual(changes);
  for (const lines of found) {
    lines.slice(1).forEach((line, i) => expect(lines[i].y - line.y).toBeCloseTo(13.775, 1));
  }
});

test("clauses and the signature block are never split across pages", async () => {
  const agreement = buildNda(template, COMPLETE_VALUES);
  const pages = (await pdfPages(agreement)).map(withoutSpaces);
  const page = (text: string) => pages.findIndex((content) => content.includes(withoutSpaces(text)));
  expect(page("By signing this Cover Page")).toBe(page("Notice Address"));
  for (const block of agreement.sections[1].blocks) {
    if (block.kind !== "clause") continue;
    expect(page(`${block.number}.${plainText(block.content)}`)).toBeGreaterThan(0);
  }
});

test("no line starts with punctuation", async () => {
  const pages = await pdfLines(buildNda(template, COMPLETE_VALUES));
  const lineStarts = pages.flatMap((lines) =>
    lines.filter((line, i) => line.text.trim() && line.y !== lines[i - 1]?.y),
  );
  expect(lineStarts.filter((line) => /^[,.;:)”]/.test(line.text))).toEqual([]);
});

test("every character the form accepts can be copied from the PDF", async () => {
  const characters = Array.from({ length: 0x2200 }, (_, code) => String.fromCodePoint(code)).filter(
    (c) => isPrintable(c) && cleanText(c) === c && /[\p{L}\p{N}\p{P}\p{S}]/u.test(c),
  );
  expect(characters.length).toBeGreaterThan(1000);

  const words = characters.map((c) => `x${c}x`);
  const pages = await pdfPages({
    title: "Characters",
    sections: [{ blocks: [{ kind: "paragraph", content: [{ text: words.join(" ") }] }] }],
  });
  const printed = withoutSpaces(pages.join(""));
  expect(words.filter((word) => !printed.includes(word))).toEqual([]);
});

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { Block } from "@/lib/document";
import { buildAgreement, fileName } from "@/lib/agreement";
import type { Values } from "@/lib/definitions";
import { parseNda } from "@/lib/nda-template";
import * as values from "@/lib/values";
import { COMPLETE_VALUES, contentsOf, nda, plainText } from "./fixtures";

const readTemplate = (file: string) =>
  readFileSync(`../templates/${file}`, "utf8").replaceAll("\r\n", "\n");
const coverPageSource = readTemplate("Mutual-NDA-coverpage.md");
const termsSource = readTemplate("Mutual-NDA.md");
const INITIAL_VALUES = values.initialValues(nda.definition, "");
const validate = (changed: Values) => values.validate(nda.definition, changed);
const findTextErrors = (changed: Values) => values.findTextErrors(nda.definition, changed);

const textOf = (blocks: Block[]) => blocks.flatMap(contentsOf).map(plainText).join("\n");

function build(changes: Values = {}) {
  const [coverPage, terms] = buildAgreement(nda, { ...COMPLETE_VALUES, ...changes }).sections;
  const parts = [...coverPage.blocks, ...terms.blocks].flatMap(contentsOf).flat();
  return {
    coverPage: coverPage.blocks,
    text: textOf(coverPage.blocks),
    terms: terms.blocks,
    missing: parts.filter((part) => part.missing).map((part) => part.text),
    ticked: coverPage.blocks.filter((b) => b.kind === "option").map((b) => b.ticked),
  };
}

describe("standard terms", () => {
  test("keep the template's wording exactly, whatever is entered", () => {
    const original = termsSource
      .trim()
      .replace(/<[^>]+>|\*\*|^# |^\d+\. /gm, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\n+/g, "\n");
    expect(textOf(build().terms)).toBe(original);
    expect(build(INITIAL_VALUES).terms).toEqual(nda.terms);
  });

  test("have all 11 numbered clauses", () => {
    const numbers = nda.terms.flatMap((b) => (b.kind === "clause" ? [b.label] : []));
    expect(numbers.join(" ")).toBe("1. 2. 3. 4. 5. 6. 7. 8. 9. 10. 11.");
  });

  test("are the version that the cover page refers to", () => {
    const versions = (source: string) =>
      new Set([...source.matchAll(/(?:Version |mutual-nda\/)(\d\.\d)/g)].map((m) => m[1]));
    expect(versions(coverPageSource)).toEqual(new Set(["1.1"]));
    expect(versions(termsSource)).toEqual(new Set(["1.1"]));
  });
});

describe("cover page", () => {
  test("shows every value that was entered", () => {
    const { text, missing } = build({ modifications: "Clause 3(d) is deleted.", party2Title: "CTO" });
    for (const expected of [
      INITIAL_VALUES.purpose, "December 29, 2026", "Expires 2 years from Effective Date.",
      "5 years from Effective Date, but in the case of trade secrets",
      "Governing Law: Delaware", "Jurisdiction: New Castle, DE", "Clause 3(d) is deleted.",
      "Acme, Inc.", "Zoë Łukasz", "CEO", "legal@acme.example",
      "Globex GmbH", "Дмитрий Иванов", "CTO", "1 Main Street\nSpringfield",
    ]) {
      expect(text).toContain(expected);
    }
    expect(missing).toEqual([]);
  });

  test("puts each party's details in its own column", () => {
    const table = build().coverPage.find((block) => block.kind === "table")!;
    const rows = table.rows.map((row) => row.map(plainText));
    expect(rows).toEqual([
      ["", "PARTY 1", "PARTY 2"],
      ["Signature", "", ""],
      ["Print Name", "Zoë Łukasz", "Дмитрий Иванов"],
      ["Title", "CEO", ""],
      ["Company", "Acme, Inc.", "Globex GmbH"],
      ["Notice Address Use either email or postal address", "legal@acme.example", "1 Main Street\nSpringfield"],
      ["Date", "", ""],
    ]);
  });

  test("ticks the chosen terms and blanks the year count that no longer applies", () => {
    expect(build().ticked).toEqual([true, false, true, false]);
    const open = build({ mndaTerm: "untilTerminated", confidentialityTerm: "perpetual", mndaTermYears: "" });
    expect(open.ticked).toEqual([false, true, false, true]);
    expect(open.text).toContain("Expires ___ year(s) from Effective Date.");
    expect(open.missing).toEqual([]);
  });

  test("uses the singular for one year", () => {
    expect(build({ mndaTermYears: "1" }).text).toContain("Expires 1 year from");
  });

  test("marks the blanks that still need a value", () => {
    const { missing, text } = build(INITIAL_VALUES);
    expect(missing).toEqual([
      "[Effective date]", "[Governing law]", "[Jurisdiction]",
      "[Party 1 name]", "[Party 2 name]", "[Party 1 company]", "[Party 2 company]",
      "[Party 1 notice address]", "[Party 2 notice address]",
    ]);
    expect(text).toContain("MNDA Modifications\nNone.");
  });

  test("treats markup in a value as plain text", () => {
    const text = "**bold** | {{purpose}} [x](https://example.com) $& <b>";
    expect(build({ party1Company: text }).text).toContain(text);
  });
});

describe("template changes", () => {
  test.each([
    ["a fill-in that was reworded", coverPageSource.replace("[Today’s date]", "[Date]")],
    ["a new fill-in", `${coverPageSource}\n\nFee: [Amount]`],
    ["markdown that is not supported", `${coverPageSource}\n\n> A quote`],
  ])("reject %s", (_, source) => {
    expect(() => parseNda(source, termsSource)).toThrow();
  });

  test("reject a fill-in added to the standard terms", () => {
    const terms = `${termsSource}\n\n12. **Fee**. The fee is [amount].`;
    expect(() => parseNda(coverPageSource, terms)).toThrow("[amount]");
  });

  test("allow either kind of line ending", () => {
    const crlf = (source: string) => source.replaceAll("\n", "\r\n");
    expect(parseNda(crlf(coverPageSource), crlf(termsSource))).toEqual(
      parseNda(coverPageSource, termsSource),
    );
  });
});

describe("validation", () => {
  test("accepts complete values, with title and modifications left empty", () => {
    expect(validate({ ...COMPLETE_VALUES, party1Title: "", modifications: "" })).toEqual({});
  });

  test("requires everything else, and ignores spaces", () => {
    const blank = Object.fromEntries(Object.keys(INITIAL_VALUES).map((f) => [f, "  "]));
    const errors = validate({ ...INITIAL_VALUES, ...blank, mndaTerm: "fixed", confidentialityTerm: "fixed" });
    expect(Object.keys(errors).sort()).toEqual([
      "confidentialityYears", "effectiveDate", "governingLaw", "jurisdiction", "mndaTermYears",
      "party1Address", "party1Company", "party1Name",
      "party2Address", "party2Company", "party2Name", "purpose",
    ]);
  });

  test.each(["", "0", "-1", "1.5", "100", "two"])("rejects %j as a year count", (mndaTermYears) => {
    expect(validate({ ...COMPLETE_VALUES, mndaTermYears })).toHaveProperty("mndaTermYears");
    expect(validate({ ...COMPLETE_VALUES, mndaTermYears, mndaTerm: "untilTerminated" })).toEqual({});
  });

  // Chrome's date input accepts all of these.
  test.each(["20266-12-29", "0026-12-29", "1999-12-31"])("rejects %s as a date", (effectiveDate) => {
    expect(validate({ ...COMPLETE_VALUES, effectiveDate })).toHaveProperty("effectiveDate");
    expect(build({ effectiveDate }).missing).toEqual(["[Effective date]"]);
  });

  test("reports text over the limit instead of cutting it off", () => {
    const modifications = "x".repeat(5001);
    expect(findTextErrors({ ...COMPLETE_VALUES, modifications })).toEqual({
      modifications:
        "MNDA modifications is too long: it has 5,001 characters and the limit is 5,000",
    });
    expect(validate({ ...COMPLETE_VALUES, modifications: "x".repeat(5000) })).toEqual({});
  });

  test("limits a notice address to 10 lines", () => {
    const lines = (count: number) => Array(count).fill("a").join("\n");
    expect(validate({ ...COMPLETE_VALUES, party1Address: lines(10) })).toEqual({});
    expect(validate({ ...COMPLETE_VALUES, party1Address: lines(11) })).toHaveProperty("party1Address");
  });

  test.each(["山田太郎", "محمد", "देबनाथ", "Thịnh", "Acme 🚀"])("flags %s as unprintable", (party1Name) => {
    expect(Object.keys(findTextErrors({ ...COMPLETE_VALUES, party1Name }))).toEqual(["party1Name"]);
  });

  test.each([
    ["accents typed as separate characters", "Zoe\u0308 Nun\u0303ez"],
    ["zero-width characters", "Zoë \u200bNuñez\ufeff"],
    ["direction marks", "\u2068Zoë Nuñez\u2069"],
    ["thin, narrow and non-breaking spaces", "Zoë\u2009Nuñez\u202f\u00a0"],
  ])("accepts pasted text with %s", (_, party1Name) => {
    expect(validate({ ...COMPLETE_VALUES, party1Name })).toEqual({});
    expect(build({ party1Name }).text).toContain("Zoë Nuñez");
  });

  test("keeps line breaks pasted from Word", () => {
    expect(build({ party1Address: "1 High St\u000bLeeds\r\nUK" }).text).toContain("1 High St\nLeeds\nUK");
  });
});

test("the file is named after both companies", () => {
  expect(fileName(nda.definition, COMPLETE_VALUES)).toBe("Mutual-NDA-Acme-Inc-Globex-GmbH.pdf");
  expect(fileName(nda.definition, { ...COMPLETE_VALUES, party1Company: "../a:b*c", party2Company: "Łódź & Co" }))
    .toBe("Mutual-NDA-a-b-c-Łódź-Co.pdf");
});

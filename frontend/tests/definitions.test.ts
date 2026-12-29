import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { buildAgreement, fieldOf } from "@/lib/agreement";
import { activeFields, fieldsOf, NONE, type Values } from "@/lib/definitions";
import type { Block } from "@/lib/document";
import { initialValues, isPrintable, neededFields, validate } from "@/lib/values";
import { contentsOf, definitions, fillIn, plainText, templateOf } from "./fixtures";

const catalog: { name: string; filename: string }[] = JSON.parse(
  readFileSync("../catalog.json", "utf8"),
);

const coverText = (id: string, values: Values) =>
  buildAgreement(templateOf(id), values).sections[0].blocks
    .flatMap(contentsOf)
    .map(plainText)
    .join("\n");

test("every template can be created", () => {
  const used = definitions.map((d) => d.template).sort();
  const templates = readdirSync("../templates").filter((file) => file.endsWith(".md"));
  expect(used).toEqual(templates.filter((file) => file !== "Mutual-NDA-coverpage.md").sort());
});

describe.each(definitions)("$name", (definition) => {
  const template = readFileSync(`../templates/${definition.template}`, "utf8");
  const fields = definition.groups.flatMap((group) => group.fields);
  const suggested = initialValues(definition, "2026-12-29");

  test("has the name that the catalog gives it", () => {
    expect(catalog).toContainEqual(
      expect.objectContaining({ name: definition.name, filename: definition.template }),
    );
  });

  test("asks for every detail that the terms refer to", () => {
    const marked = [...template.matchAll(/_link"[^>]*>([^<]+)</g)].map((m) =>
      m[1].replace(/[’']s$/, "").trim(),
    );
    const known = new Set([
      ...fields.flatMap((field) => field.terms ?? []),
      ...definition.parties.map(({ role }) => role),
      definition.addressLabel,
      // The agreement that an addition belongs to is described in its own words.
      ...(definition.id === "mutual-nda" ? ["Purpose", "Standard Terms", "Cover Page"] : []),
    ]);
    expect([...new Set(marked)].filter((name) => !known.has(name))).toEqual([]);
    for (const name of fields.flatMap((field) => field.terms ?? [])) {
      if (definition.id !== "mutual-nda") expect(template, name).toContain(name);
    }
  });

  test("has consistent fields", () => {
    const ids = fieldsOf(definition).map((field) => field.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const field of fieldsOf(definition)) {
      expect(Boolean(field.ifNone), `${field.id} says what none means`).toBe(field.need === "decide");
      if (field.type === "wording") expect(field.help, field.id).toBeTruthy();
      if (field.when) {
        const other = fieldOf(definition, field.when.field);
        if (field.when.is) expect(other.options).toContain(field.when.is);
      }
    }
    expect([...JSON.stringify(definition)].filter((c) => !isPrintable(c) && c !== "\n")).toEqual([]);
  });

  test("starts incomplete, and is complete once everything is filled in", () => {
    expect(neededFields(definition, suggested).slice(0, 2).map((field) => field.id)).toEqual([
      "party1Company", "party2Company",
    ]);
    expect(validate(definition, fillIn(definition))).toEqual({});
    expect(neededFields(definition, fillIn(definition))).toEqual([]);
  });

  test("shows every detail on the cover page, and marks what is missing", () => {
    const values = fillIn(definition);
    const text = coverText(definition.id, values);
    for (const field of fieldsOf(definition)) {
      if (field.type === "text" || field.type === "long") expect(text).toContain(values[field.id]);
    }

    const { blocks } = buildAgreement(templateOf(definition.id), suggested).sections[0];
    const missing = blocks.flatMap(contentsOf).flat().filter((part) => part.missing);
    const needed = neededFields(definition, suggested).map((field) => `[${field.label}]`);
    expect(new Set(missing.map((part) => part.text))).toEqual(new Set(needed));
  });

  test("can be completed by saying none wherever that is allowed", () => {
    const values = { ...suggested };
    for (let field; (field = neededFields(definition, values)[0]); ) {
      values[field.id] =
        field.need === "decide" ? NONE
        : field.type === "date" ? "2027-01-31"
        : field.type === "choice" ? field.options!.at(-1)!
        : "Something";
    }
    expect(validate(definition, values)).toEqual({});
    const rows = buildAgreement(templateOf(definition.id), values).sections[0].blocks
      .flatMap((block: Block) => (block.kind === "details" ? block.rows : []));
    for (const field of activeFields(definition, values)) {
      if (field.need !== "decide") continue;
      const row = rows.find(({ label }) => label === field.label)!;
      expect(plainText(row.content)).toBe(field.nonePrints ?? "None");
    }
  });
});

test("the cover page names the version of the terms", () => {
  for (const definition of definitions) {
    const terms = templateOf(definition.id).terms.flatMap(contentsOf).map(plainText).join("\n");
    const version = terms.match(/Common Paper [^\n]*?Standard Terms Version \d+\.\d+/)?.[0];
    if (version && definition.intro) expect(definition.intro).toContain(version);
  }
});

test("a detail that depends on another only counts when it applies", () => {
  const sla = templateOf("service-level").definition;
  const ids = (values: Values) => activeFields(sla, values).map((field) => field.id);
  expect(ids({})).not.toContain("uptimeCredit");
  expect(ids({ targetUptime: NONE })).not.toContain("uptimeCredit");
  expect(ids({ targetUptime: "99.9%" })).toContain("uptimeCredit");

  const psa = templateOf("professional-services").definition;
  const reviewed = { deliverables: "Designs", acceptance: "Yes" };
  const active = (values: Values) => activeFields(psa, values).map((field) => field.id);
  expect(active(reviewed)).toContain("rejectionPeriod");
  expect(active({ ...reviewed, acceptance: "No" })).not.toContain("rejectionPeriod");
  // The answer about acceptance no longer applies without deliverables.
  expect(active({ ...reviewed, deliverables: NONE })).not.toContain("rejectionPeriod");
});

test("a detail that changes the contract can't be skipped", () => {
  const { definition } = templateOf("pilot");
  const values = fillIn(definition);
  expect(validate(definition, { ...values, generalCapAmount: "" })).toEqual({
    generalCapAmount: "General Cap Amount needs a value. If there is none, tick “None”",
  });
  expect(validate(definition, { ...values, generalCapAmount: NONE })).toEqual({});
  expect(validate(definition, { ...values, governingLaw: "None" })).toHaveProperty("governingLaw");
});

test("typing the word none is not the same as choosing it", () => {
  const { definition } = templateOf("ai-addendum");
  for (const typed of ["none", "None."]) {
    const values = { ...fillIn(definition), trainingData: typed };
    expect(validate(definition, values)).toHaveProperty("trainingData");
    expect(coverText(definition.id, values)).toContain("[Training Data]");
    expect(activeFields(definition, values).map((f) => f.id)).not.toContain("trainingPurposes");
  }
});

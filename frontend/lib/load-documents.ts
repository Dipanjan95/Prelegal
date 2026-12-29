import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { AgreementTemplate } from "./agreement";
import type { Definition } from "./definitions";
import { parseNda } from "./nda-template";
import { parseTerms } from "./terms";

// These run on the server only, when the site is built.

const REPO = path.join(process.cwd(), "..");

const readDefinition = async (file: string): Promise<Definition & { template: string }> =>
  JSON.parse(await readFile(path.join(REPO, "documents", file), "utf8"));

const readTemplate = (file: string) => readFile(path.join(REPO, "templates", file), "utf8");

/** Reads what Prelegal knows about each agreement, in order of name. */
export async function loadDefinitions(): Promise<Definition[]> {
  const files = await readdir(path.join(REPO, "documents"));
  const definitions = await Promise.all(files.map(readDefinition));
  return definitions.sort((a, b) => a.name.localeCompare(b.name));
}

/** What the user sees when choosing an agreement. */
export function choicesOf(definitions: Definition[]) {
  return definitions.map(({ id, name, summary }) => ({ id, name, summary }));
}

/** Reads an agreement, with its text. */
export async function loadDocument(id: string): Promise<AgreementTemplate> {
  const definition = await readDefinition(`${id}.json`);
  const terms = await readTemplate(definition.template);
  if (id === "mutual-nda") {
    return { definition, ...parseNda(await readTemplate("Mutual-NDA-coverpage.md"), terms) };
  }
  return { definition, coverPage: null, terms: parseTerms(terms) };
}

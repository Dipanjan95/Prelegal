import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseNdaTemplate, type NdaTemplate } from "./nda-document";

const TEMPLATES_DIRECTORY = path.join(process.cwd(), "..", "templates");

/** Reads the NDA from the repo's templates directory. Runs on the server only. */
export async function loadNdaTemplate(): Promise<NdaTemplate> {
  const [coverPage, terms] = await Promise.all(
    ["Mutual-NDA-coverpage.md", "Mutual-NDA.md"].map((file) =>
      readFile(path.join(TEMPLATES_DIRECTORY, file), "utf8"),
    ),
  );
  return parseNdaTemplate(coverPage, terms);
}

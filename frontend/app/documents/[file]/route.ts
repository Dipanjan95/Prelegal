import { loadDefinitions, loadDocument } from "@/lib/load-documents";

// Each agreement is a file, such as /documents/pilot.json. The page loads the one
// that the user chooses, because all of them together would be slow to load.
export const dynamic = "force-static";
export const dynamicParams = false;

export async function generateStaticParams() {
  return (await loadDefinitions()).map(({ id }) => ({ file: `${id}.json` }));
}

export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  return Response.json(await loadDocument(file.replace(/\.json$/, "")));
}

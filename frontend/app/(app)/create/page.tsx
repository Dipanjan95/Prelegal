import type { Metadata } from "next";
import { Suspense } from "react";
import { Editor } from "@/components/Editor";
import { choicesOf, loadDefinitions } from "@/lib/load-documents";

export const metadata: Metadata = {
  title: "Create an agreement",
  description: "Create a legal agreement by chatting with an AI, then download it as a PDF.",
};

export default async function CreatePage() {
  // The address has the document to open, which isn't known when the site is built.
  return (
    <Suspense>
      <Editor choices={choicesOf(await loadDefinitions())} />
    </Suspense>
  );
}

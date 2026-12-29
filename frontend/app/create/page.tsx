import type { Metadata } from "next";
import { AgreementCreator } from "@/components/AgreementCreator";
import { choicesOf, loadDefinitions } from "@/lib/load-documents";

export const metadata: Metadata = {
  title: "Create an agreement",
  description: "Create a legal agreement by chatting with an AI, then download it as a PDF.",
};

export default async function CreatePage() {
  return <AgreementCreator choices={choicesOf(await loadDefinitions())} />;
}

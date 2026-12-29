import type { Metadata } from "next";
import { NdaCreator } from "@/components/NdaCreator";
import { loadNdaTemplate } from "@/lib/load-nda-template";

export const metadata: Metadata = {
  title: "Mutual NDA creator",
  description:
    "Create a Mutual NDA by chatting with an AI, then download it as a PDF.",
};

export default async function NdaPage() {
  return <NdaCreator template={await loadNdaTemplate()} />;
}

import type { Metadata } from "next";
import { NdaCreator } from "@/components/NdaCreator";
import { loadNdaTemplate } from "@/lib/load-nda-template";

export const metadata: Metadata = {
  title: "Mutual NDA creator",
  description:
    "Fill in the details, check the agreement and download a Mutual NDA as a PDF.",
};

export default async function NdaPage() {
  return <NdaCreator template={await loadNdaTemplate()} />;
}

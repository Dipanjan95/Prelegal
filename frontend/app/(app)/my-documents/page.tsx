import type { Metadata } from "next";
import { MyDocuments } from "@/components/MyDocuments";
import { loadDefinitions } from "@/lib/load-documents";

export const metadata: Metadata = { title: "My documents" };

export default async function MyDocumentsPage() {
  return <MyDocuments definitions={await loadDefinitions()} />;
}

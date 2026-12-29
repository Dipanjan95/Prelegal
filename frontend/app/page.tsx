import { NdaCreator } from "@/components/NdaCreator";
import { loadNdaTemplate } from "@/lib/load-nda-template";

export default async function Home() {
  return <NdaCreator template={await loadNdaTemplate()} />;
}

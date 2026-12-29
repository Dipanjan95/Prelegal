import { pdf } from "@react-pdf/renderer";
import type { AgreementDocument } from "@/lib/document";
import { AgreementPdf } from "./AgreementPdf";
import { registerFonts } from "./fonts";

registerFonts("/fonts");

/** Creates the PDF in the browser and saves it to the user's device. */
export async function downloadPdf(agreement: AgreementDocument, fileName: string) {
  const blob = await pdf(<AgreementPdf agreement={agreement} />).toBlob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Some browsers start the download after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

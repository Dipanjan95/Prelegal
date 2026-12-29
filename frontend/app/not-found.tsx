import Link from "next/link";
import { SECONDARY_BUTTON_STYLE } from "@/components/styles";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-desk px-5 text-center">
      <p className="mb-8 font-heading text-4xl font-semibold">Prelegal</p>
      <h1 className="font-heading text-2xl font-semibold">This page doesn’t exist</h1>
      <p className="mt-2 mb-6 text-muted">Check the address, or go back to your documents.</p>
      <Link href="/my-documents/" className={SECONDARY_BUTTON_STYLE}>
        Go to My documents
      </Link>
    </main>
  );
}

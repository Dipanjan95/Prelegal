"use client";

import {
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { buildNda, ndaFileName, type NdaTemplate } from "@/lib/nda-document";
import {
  findTextErrors,
  INITIAL_VALUES,
  validate,
  type FieldErrors,
  type FieldId,
  type NdaValues,
} from "@/lib/nda-values";
import { AgreementPreview } from "./AgreementPreview";
import { NdaForm } from "./NdaForm";

export function NdaCreator({ template }: { template: NdaTemplate }) {
  const today = useToday();
  const [edits, setEdits] = useState<Partial<NdaValues>>({});
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [download, setDownload] = useState<"idle" | "preparing" | "failed">("idle");
  const errorSummary = useRef<HTMLDivElement>(null);

  const values = useMemo(
    () => ({ ...INITIAL_VALUES, effectiveDate: today, ...edits }),
    [today, edits],
  );
  const agreement = useMemo(() => buildNda(template, values), [template, values]);
  const errors = showAllErrors ? validate(values) : findTextErrors(values);

  function changeField(field: FieldId, value: string) {
    setEdits((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (download === "preparing") return;

    if (Object.keys(validate(values)).length > 0) {
      setShowAllErrors(true);
      setDownload("idle");
      // The summary is always mounted, so it can take focus straight away.
      errorSummary.current?.focus();
      return;
    }

    setShowAllErrors(false);
    setDownload("preparing");
    try {
      // The PDF library is large, so load it only when it is needed.
      const { downloadPdf } = await import("@/pdf/download-pdf");
      await downloadPdf(agreement, ndaFileName(values));
      setDownload("idle");
    } catch (error) {
      console.error(error);
      setDownload("failed");
    }
  }

  return (
    <main className="lg:grid lg:h-dvh lg:grid-cols-[minmax(24rem,32rem)_1fr]">
      <form
        noValidate
        onSubmit={handleSubmit}
        className="flex flex-col lg:min-h-0"
      >
        <div className="flex-1 px-5 py-8 sm:px-8 lg:overflow-y-auto">
          <h1 className="font-heading text-3xl font-semibold text-balance">
            Create a Mutual NDA
          </h1>
          <p className="mt-2 mb-8 text-muted">
            Fill in the details and check them in the agreement. When it’s
            ready, download the PDF to sign.
          </p>
          <div ref={errorSummary} tabIndex={-1} className="outline-none">
            {showAllErrors && <ErrorSummary errors={errors} />}
          </div>
          <NdaForm values={values} errors={errors} onChange={changeField} />
        </div>
        <div className="border-t border-line/50 px-5 py-4 sm:px-8">
          <button
            type="submit"
            disabled={download === "preparing"}
            className="w-full rounded-sm bg-ink px-5 py-3 font-semibold text-white hover:bg-[#1f3a6b] disabled:opacity-70"
          >
            {download === "preparing" ? "Preparing PDF…" : "Download PDF"}
          </button>
          <p role="alert" className="text-sm font-semibold text-alert">
            {download === "failed" && (
              <span className="mt-2 block">
                The PDF couldn’t be created. Check your connection and try again.
              </span>
            )}
          </p>
        </div>
      </form>
      <section
        aria-label="Agreement preview"
        tabIndex={0}
        className="bg-desk px-3 py-8 sm:px-8 lg:overflow-y-auto"
      >
        <AgreementPreview agreement={agreement} />
      </section>
    </main>
  );
}

function ErrorSummary({ errors }: { errors: FieldErrors }) {
  const entries = Object.entries(errors);
  if (entries.length === 0) return null;
  return (
    <div className="mb-8 rounded-sm border-2 border-alert p-4">
      <h2 className="font-semibold">Fix these to download the NDA</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-alert">
        {entries.map(([field, message]) => (
          <li key={field}>
            <a href={`#${field}`} className="underline">
              {message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Today's date in the user's time zone, in the format of a date input. It is
 * empty in the prerendered page, which would otherwise show the build date.
 */
function useToday(): string {
  return useSyncExternalStore(subscribeToNothing, getToday, () => "");
}

const subscribeToNothing = () => () => {};

function getToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

"use client";

import {
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { flushSync } from "react-dom";
import { askAi, describeUpdates, type ChatMessage } from "@/lib/nda-chat";
import { buildNda, ndaFileName, type NdaTemplate } from "@/lib/nda-document";
import {
  FIELD_LABELS,
  findTextErrors,
  INITIAL_VALUES,
  termOf,
  validate,
  type FieldErrors,
  type FieldId,
  type NdaValues,
} from "@/lib/nda-values";
import { AgreementPreview } from "./AgreementPreview";
import { NdaChat, type ChatAnswer } from "./NdaChat";
import { NdaForm } from "./NdaForm";
import { SUBMIT_BUTTON_STYLE } from "./styles";

type View = "chat" | "details";

export function NdaCreator({ template }: { template: NdaTemplate }) {
  const today = useToday();
  const [edits, setEdits] = useState<Partial<NdaValues>>({});
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [download, setDownload] = useState<"idle" | "preparing" | "failed">("idle");
  const [view, setView] = useState<View>("chat");
  const errorSummary = useRef<HTMLDivElement>(null);
  /** The fields edited in the form since the last chat message was sent. */
  const editedSinceSend = useRef(new Set<FieldId>());

  const values = useMemo(
    () => ({ ...INITIAL_VALUES, effectiveDate: today, ...edits }),
    [today, edits],
  );
  const agreement = useMemo(() => buildNda(template, values), [template, values]);
  const errors = showAllErrors ? validate(values) : findTextErrors(values);

  function changeField(field: FieldId, value: string) {
    editedSinceSend.current.add(termOf(field));
    setEdits((current) => ({ ...current, [field]: value }));
  }

  async function handleChat(messages: ChatMessage[]): Promise<ChatAnswer> {
    editedSinceSend.current.clear();
    const { reply, updates, rejected } = await askAi(messages, values, edits, today);

    // Anything the user typed while waiting is newer than the AI's answer.
    const fields = Object.keys(updates) as FieldId[];
    const overridden = fields.filter((field) => editedSinceSend.current.has(termOf(field)));
    const applied: Partial<NdaValues> = { ...updates };
    for (const field of overridden) delete applied[field];
    setEdits((current) => ({ ...current, ...applied }));

    const notRecorded = new Set([...rejected, ...overridden].map(termOf));
    return {
      reply,
      recorded: describeUpdates(applied, values),
      notRecorded: [...notRecorded].map((field) => FIELD_LABELS[field]),
    };
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (download === "preparing") return;

    if (Object.keys(validate(values)).length > 0) {
      // The summary can only take focus once its view is showing.
      flushSync(() => {
        setView("details");
        setShowAllErrors(true);
        setDownload("idle");
      });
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
    <main className="border-t-4 border-accent lg:grid lg:h-dvh lg:grid-cols-[minmax(24rem,32rem)_1fr]">
      <div className={`flex flex-col lg:min-h-0 ${view === "chat" ? "h-dvh lg:h-auto" : ""}`}>
        <header className="border-b border-line/50 px-5 py-4 sm:px-8 sm:pt-6">
          <h1 className="font-heading text-2xl font-semibold sm:text-3xl">
            Create a Mutual NDA
          </h1>
          <p className="mt-1 text-muted max-sm:hidden">
            Check each detail in the agreement. When it’s ready, download the
            PDF to sign.
          </p>
          <ViewSwitch view={view} onChange={setView} />
        </header>
        <NdaChat hidden={view !== "chat"} onAsk={handleChat} />
        <form
          id="nda-details"
          noValidate
          onSubmit={handleSubmit}
          hidden={view !== "details"}
          className="flex-1 px-5 py-8 sm:px-8 lg:overflow-y-auto"
        >
          <div ref={errorSummary} tabIndex={-1} className="outline-none">
            {showAllErrors && <ErrorSummary errors={errors} />}
          </div>
          <NdaForm values={values} errors={errors} onChange={changeField} />
        </form>
        <div className="border-t border-line/50 px-5 py-4 sm:px-8">
          <button
            type="submit"
            form="nda-details"
            disabled={download === "preparing"}
            className={`${SUBMIT_BUTTON_STYLE} w-full`}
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
      </div>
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

function ViewSwitch({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  const button = (name: View, label: string) => (
    <button
      type="button"
      aria-pressed={view === name}
      onClick={() => onChange(name)}
      className="flex-1 rounded-sm px-3 py-1.5 font-semibold text-muted aria-pressed:bg-white aria-pressed:text-ink"
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="View" className="mt-4 flex gap-1 rounded-sm bg-desk p-1">
      {button("chat", "Chat")}
      {button("details", "Edit details")}
    </div>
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

"use client";

import {
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import {
  buildAgreement,
  fieldOf,
  fileName,
  type AgreementTemplate,
} from "@/lib/agreement";
import { askAi, ChatError, describeUpdates, inputsOf, type ChatMessage } from "@/lib/chat";
import { fieldsOf, type Definition, type Values } from "@/lib/definitions";
import { findTextErrors, initialValues, validate, type Errors } from "@/lib/values";
import { AgreementForm } from "./AgreementForm";
import { AgreementPreview } from "./AgreementPreview";
import { Chat, type ChatAnswer } from "./Chat";
import { DocumentList, type DocumentChoice } from "./DocumentList";
import { SUBMIT_BUTTON_STYLE } from "./styles";

type View = "chat" | "details";

/** On small screens, the list of agreements shows a little below the chat. */
const HEIGHTS = { chat: "h-dvh lg:h-auto", list: "h-[75dvh] lg:h-auto", details: "" };

export function AgreementCreator({ choices }: { choices: DocumentChoice[] }) {
  const today = useToday();
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [templates, setTemplates] = useState<Record<string, AgreementTemplate>>({});
  const [loadFailed, setLoadFailed] = useState(false);
  /** The details of each agreement, so that none are lost by changing to another. */
  const [allEdits, setAllEdits] = useState<Record<string, Values>>({});
  const [view, setView] = useState<View>("chat");
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [download, setDownload] = useState<"idle" | "preparing" | "failed">("idle");
  const heading = useRef<HTMLHeadingElement>(null);
  const errorSummary = useRef<HTMLDivElement>(null);

  // These change while the AI is replying, when its answer still has to be used.
  const openDocument = useRef<string | null>(null);
  /** The fields edited in the form since the last chat message, by agreement. */
  const editedSinceSend = useRef(new Set<string>());
  /** The agreement that the AI was last told about. */
  const lastDiscussed = useRef<string | null>(null);

  const template = documentId ? templates[documentId] : undefined;
  const edits = documentId ? allEdits[documentId] : undefined;
  const values = useMemo<Values>(
    () => (template ? { ...initialValues(template.definition, today), ...edits } : {}),
    [template, today, edits],
  );
  const agreement = useMemo(
    () => template && buildAgreement(template, values),
    [template, values],
  );
  const errors: Errors = !template
    ? {}
    : showAllErrors
      ? validate(template.definition, values)
      : findTextErrors(template.definition, values);

  async function loadTemplate(id: string): Promise<AgreementTemplate> {
    if (templates[id]) return templates[id];
    const response = await fetch(`/documents/${id}.json`);
    if (!response.ok) throw new Error(`Loading the agreement failed: ${response.status}`);
    const loaded: AgreementTemplate = await response.json();
    setTemplates((current) => ({ ...current, [id]: loaded }));
    return loaded;
  }

  async function open(id: string | null) {
    openDocument.current = id;
    setDocumentId(id);
    setShowAllErrors(false);
    setDownload("idle");
    setLoadFailed(false);
    if (!id) return setView("chat");
    try {
      await loadTemplate(id);
    } catch (error) {
      console.error(error);
      if (openDocument.current === id) setLoadFailed(true);
    }
  }

  /** Opens the agreement that the user chose, whose button then disappears. */
  function choose(id: string | null) {
    flushSync(() => void open(id));
    heading.current?.focus();
  }

  function changeField({ id: document }: Definition, input: string, value: string) {
    editedSinceSend.current.add(`${document}/${input}`);
    setAllEdits((current) => ({
      ...current,
      [document]: { ...current[document], [input]: value },
    }));
  }

  async function handleChat(messages: ChatMessage[]): Promise<ChatAnswer> {
    editedSinceSend.current.clear();
    const state = template && { definition: template.definition, values, edits: edits ?? {} };
    const isNew = documentId !== lastDiscussed.current;
    const { reply, document, updates, rejected } = await askAi(
      messages,
      today,
      state ?? null,
      isNew,
    );
    lastDiscussed.current = state ? documentId : null;
    if (!document) return { reply };

    const { definition } = await loadTemplate(document).catch(() => {
      throw new ChatError("The agreement couldn’t be loaded. Check your connection and try again.");
    });
    const isSwitch = document !== documentId;
    const opens = isSwitch && openDocument.current === documentId;
    if (opens) open(document);
    // If the AI filled in some details, it already knew about this agreement.
    if (isSwitch && Object.keys(updates).length > 0) lastDiscussed.current = document;

    // Anything the user typed while waiting is newer than the AI's answer. The AI
    // also doesn't know what is already in an agreement that it changes to.
    const before = allEdits[document] ?? {};
    const isOverridden = (input: string) =>
      editedSinceSend.current.has(`${document}/${input}`) || (isSwitch && input in before);
    const applied = { ...updates };
    const notRecorded = new Set(rejected);
    for (const field of fieldsOf(definition)) {
      const inputs = inputsOf(field);
      if (!inputs.some((input) => input in updates) || !inputs.some(isOverridden)) continue;
      for (const input of inputs) delete applied[input];
      notRecorded.add(field.id);
    }
    setAllEdits((current) => ({
      ...current,
      [document]: { ...current[document], ...applied },
    }));

    return {
      reply,
      openedDocument: opens ? definition.name : undefined,
      // The user can have opened another agreement in the meantime.
      recordedIn: openDocument.current === document ? undefined : definition.name,
      recorded: describeUpdates(definition, applied, {
        ...initialValues(definition, today),
        ...before,
      }),
      notRecorded: [...notRecorded].map((id) => fieldOf(definition, id).label),
    };
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (download === "preparing" || !template || !agreement) return;

    if (Object.keys(validate(template.definition, values)).length > 0) {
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
      await downloadPdf(agreement, fileName(template.definition, values));
      setDownload("idle");
    } catch (error) {
      console.error(error);
      setDownload("failed");
    }
  }

  const name = choices.find((choice) => choice.id === documentId)?.name;
  return (
    <main className="border-t-4 border-accent lg:grid lg:h-dvh lg:grid-cols-[minmax(24rem,32rem)_1fr]">
      <div className={`flex flex-col lg:min-h-0 ${HEIGHTS[documentId ? view : "list"]}`}>
        <header className="border-b border-line/50 px-5 py-4 sm:px-8 sm:pt-6">
          <h1
            ref={heading}
            tabIndex={-1}
            className="font-heading text-2xl font-semibold text-balance outline-none sm:text-3xl"
          >
            {name ?? "Create an agreement"}
          </h1>
          <p className="mt-1 text-muted max-sm:hidden">
            {name
              ? "Check each detail in the agreement. When it’s ready, download the PDF to sign."
              : "Tell the AI what you need, or choose an agreement from the list."}
          </p>
          {name && (
            <>
              <button
                type="button"
                onClick={() => choose(null)}
                className="mt-1 text-sm font-semibold underline"
              >
                Change agreement
              </button>
              <ViewSwitch view={view} onChange={setView} />
            </>
          )}
        </header>
        <Chat hidden={view !== "chat"} onAsk={handleChat} />
        {template && (
          <>
            <form
              id="details"
              noValidate
              onSubmit={handleSubmit}
              hidden={view !== "details"}
              className="flex-1 px-5 py-8 sm:px-8 lg:overflow-y-auto"
            >
              <div ref={errorSummary} tabIndex={-1} className="outline-none">
                {showAllErrors && <ErrorSummary errors={errors} />}
              </div>
              <AgreementForm
                definition={template.definition}
                values={values}
                errors={errors}
                onChange={(input, value) => changeField(template.definition, input, value)}
              />
            </form>
            <div className="border-t border-line/50 px-5 py-4 sm:px-8">
              <button
                type="submit"
                form="details"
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
          </>
        )}
      </div>
      <Pane label={agreement ? "Agreement preview" : "Choose an agreement"}>
        {agreement ? (
          <AgreementPreview agreement={agreement} />
        ) : !documentId ? (
          <DocumentList choices={choices} started={Object.keys(allEdits)} onChoose={choose} />
        ) : loadFailed ? (
          <p role="alert">
            The agreement couldn’t be loaded.{" "}
            <button type="button" onClick={() => open(documentId)} className="font-semibold underline">
              Try again
            </button>
          </p>
        ) : (
          <p role="status">Loading the agreement…</p>
        )}
      </Pane>
    </main>
  );
}

function Pane({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      tabIndex={0}
      className="bg-desk px-3 py-8 sm:px-8 lg:overflow-y-auto"
    >
      {children}
    </section>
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

function ErrorSummary({ errors }: { errors: Errors }) {
  const entries = Object.entries(errors);
  if (entries.length === 0) return null;
  return (
    <div className="mb-8 rounded-sm border-2 border-alert p-4">
      <h2 className="font-semibold">Fix these to download the agreement</h2>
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

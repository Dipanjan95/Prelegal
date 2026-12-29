"use client";

import {
  useEffect,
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
import { fieldsOf, type Values } from "@/lib/definitions";
import { DRAFT_NOTICE } from "@/lib/disclaimer";
import { changeDraft, fetchTemplate, hasDetails, type Draft } from "@/lib/documents";
import { saver, type SaveState } from "@/lib/saver";
import { findTextErrors, initialValues, validate, type Errors } from "@/lib/values";
import { AgreementForm } from "./AgreementForm";
import { AgreementPreview } from "./AgreementPreview";
import { Chat, type ChatAnswer } from "./Chat";
import { DocumentList, type DocumentChoice } from "./DocumentList";
import type { OpenedDocument } from "./Editor";
import { Loading, LoadFailed } from "./Loading";
import { LINK_STYLE, SUBMIT_BUTTON_STYLE } from "./styles";

/** Large screens always show the preview, beside the chat or the details. */
type View = "chat" | "details" | "preview";

/** How long to wait after a key is pressed before saving. */
const TYPING_PAUSE = 1000;

/**
 * On small screens, the chat fills the screen under the header, and the list of
 * agreements shows a little below the chat.
 */
const HEIGHTS = {
  chat: "max-lg:h-[calc(100dvh-3.75rem)]",
  list: "max-lg:h-[70dvh]",
  details: "",
  preview: "",
};

export function AgreementCreator({
  choices,
  opened,
}: {
  choices: DocumentChoice[];
  /** The saved document to go on with. */
  opened?: OpenedDocument;
}) {
  const today = useToday();
  const openedKind = opened?.draft.kind ?? null;
  const [kind, setKind] = useState(openedKind);
  const [templates, setTemplates] = useState<Record<string, AgreementTemplate>>(
    opened ? { [opened.draft.kind]: opened.template } : {},
  );
  const [loadFailed, setLoadFailed] = useState(false);
  /**
   * The document for each kind of agreement that the user has worked on since this
   * page opened, so that changing to another kind doesn't lose any details.
   */
  const [drafts, setDrafts] = useState<Record<string, Draft>>(
    opened ? { [opened.draft.kind]: opened.draft } : {},
  );
  const [view, setView] = useState<View>("chat");
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [download, setDownload] = useState<"idle" | "preparing" | "failed">("idle");
  const heading = useRef<HTMLHeadingElement>(null);
  const errorSummary = useRef<HTMLDivElement>(null);

  // These change while the AI is replying, when its answer still has to be used.
  const latestDrafts = useRef(drafts);
  const isOnPage = useRef(true);
  const openKind = useRef(openedKind);
  /** The fields edited in the form since the last chat message, by agreement. */
  const editedSinceSend = useRef(new Set<string>());
  /** The agreement that the AI was last told about. */
  const lastDiscussed = useRef<string | null>(null);

  const template = kind ? templates[kind] : undefined;
  const draft = kind ? drafts[kind] : undefined;
  const startedOn = draft?.startedOn ?? today;
  const edits = draft?.edits;
  const values = useMemo<Values>(
    () => (template ? { ...initialValues(template.definition, startedOn), ...edits } : {}),
    [template, startedOn, edits],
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

  const saveState = useSaveState(draft?.id);
  const savedId = saveState.isStored ? draft?.id : undefined;
  useEffect(() => {
    // Loading the page again opens the same document.
    window.history.replaceState(null, "", savedId ? `/create/?id=${savedId}` : "/create/");
  }, [savedId]);

  useEffect(() => {
    isOnPage.current = true;
    return () => {
      isOnPage.current = false;
    };
  }, []);

  async function loadTemplate(id: string): Promise<AgreementTemplate> {
    if (templates[id]) return templates[id];
    const loaded = await fetchTemplate(id);
    setTemplates((current) => ({ ...current, [id]: loaded }));
    return loaded;
  }

  async function open(id: string | null) {
    openKind.current = id;
    setKind(id);
    setShowAllErrors(false);
    setDownload("idle");
    setLoadFailed(false);
    if (!id) {
      // The document is safe in My documents, whatever the user chooses next.
      void saver.flush();
      return setView("chat");
    }
    try {
      await loadTemplate(id);
    } catch (error) {
      console.error(error);
      if (openKind.current === id) setLoadFailed(true);
    }
  }

  /** Opens the agreement that the user chose, whose button then disappears. */
  function choose(id: string | null) {
    flushSync(() => void open(id));
    heading.current?.focus();
  }

  /** Changes some details, and saves the document once it has any. */
  function record(changedKind: string, changes: Values, delay: number) {
    const before = latestDrafts.current[changedKind];
    const changed = changeDraft(before, changedKind, changes, today);
    latestDrafts.current = { ...latestDrafts.current, [changedKind]: changed };
    setDrafts(latestDrafts.current);

    if (hasDetails(changed) || saver.has(changed.id)) saver.schedule(changed, delay);
  }

  function changeField(input: string, value: string) {
    if (!kind) return;
    editedSinceSend.current.add(`${kind}/${input}`);
    record(kind, { [input]: value }, TYPING_PAUSE);
  }

  async function handleChat(messages: ChatMessage[]): Promise<ChatAnswer> {
    editedSinceSend.current.clear();
    const state = template && { definition: template.definition, values, edits: edits ?? {} };
    const isNew = kind !== lastDiscussed.current;
    const { reply, document, updates, rejected } = await askAi(
      messages,
      today,
      state ?? null,
      isNew,
    );
    lastDiscussed.current = state ? kind : null;
    // After the user has left, this page's version of the document can be an old one.
    if (!document || !isOnPage.current) return { reply };

    const { definition } = await loadTemplate(document).catch(() => {
      throw new ChatError("The agreement couldn’t be loaded. Check your connection and try again.");
    });
    const isSwitch = document !== kind;
    const opens = isSwitch && openKind.current === kind;
    if (opens) open(document);
    // If the AI filled in some details, it already knew about this agreement.
    if (isSwitch && Object.keys(updates).length > 0) lastDiscussed.current = document;

    // Anything the user typed while waiting is newer than the AI's answer. The AI
    // also doesn't know what is already in an agreement that it changes to.
    const target = latestDrafts.current[document];
    const before = target?.edits ?? {};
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
    if (Object.keys(applied).length > 0) record(document, applied, 0);

    return {
      reply,
      openedDocument: opens ? definition.name : undefined,
      // The user can have opened another agreement in the meantime.
      recordedIn: openKind.current === document ? undefined : definition.name,
      recorded: describeUpdates(definition, applied, {
        ...initialValues(definition, target?.startedOn ?? today),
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

  const name = choices.find((choice) => choice.id === kind)?.name;
  const loading = loadFailed ? (
    <LoadFailed what="The agreement" onRetry={() => open(kind)} />
  ) : (
    <Loading what="the agreement" />
  );
  return (
    <main className="flex-1 lg:grid lg:min-h-0 lg:grid-cols-[minmax(24rem,32rem)_1fr]">
      <div className={`flex flex-col lg:min-h-0 ${HEIGHTS[kind ? view : "list"]}`}>
        <div className="border-b border-line/50 px-5 py-4 sm:px-8 sm:pt-6">
          <h1
            ref={heading}
            tabIndex={-1}
            className="font-heading text-2xl font-semibold text-balance outline-none sm:text-3xl"
          >
            {name ?? "Create an agreement"}
          </h1>
          {name ? (
            <div className="mt-1 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">
              <SaveNote {...saveState} />
              <button type="button" onClick={() => choose(null)} className={LINK_STYLE}>
                Change agreement
              </button>
            </div>
          ) : (
            <p className="mt-1 text-muted">
              Tell the AI what you need, or choose an agreement from the list.
            </p>
          )}
          {template && <ViewSwitch view={view} onChange={setView} />}
        </div>
        <div className={`flex min-h-0 flex-1 flex-col ${view === "preview" ? "max-lg:hidden" : ""}`}>
          <Chat
            hidden={view === "details" && Boolean(template)}
            onAsk={handleChat}
            greeting={
              opened &&
              `You’re back in your ${opened.template.definition.name}. Tell me what to change or add, or use Edit details.`
            }
          />
          {template && (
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
                onChange={changeField}
              />
            </form>
          )}
        </div>
        {template && (
          // On small screens the chat needs the space, and the preview has this too.
          <div
            className={`border-t border-line/50 px-5 py-4 sm:px-8 ${view === "chat" ? "max-lg:hidden" : ""}`}
          >
            <button
              type="submit"
              form="details"
              disabled={download === "preparing"}
              aria-describedby="draft-notice"
              className={`${SUBMIT_BUTTON_STYLE} w-full`}
            >
              {download === "preparing" ? "Preparing PDF…" : "Download PDF"}
            </button>
            <p id="draft-notice" className="mt-2 text-center text-sm text-muted">
              {DRAFT_NOTICE}
            </p>
            <p role="alert" className="text-sm font-semibold text-alert">
              {download === "failed" && (
                <span className="mt-2 block">
                  The PDF couldn’t be created. Check your connection and try again.
                </span>
              )}
            </p>
          </div>
        )}
      </div>
      <Pane
        label={kind ? "Agreement preview" : "Choose an agreement"}
        // Small screens show the preview when the user asks for it.
        className={kind && template && view !== "preview" ? "max-lg:hidden" : ""}
      >
        {agreement ? (
          <>
            <p className="mx-auto mb-4 max-w-[52rem] bg-white px-4 py-2 text-sm font-semibold max-lg:hidden">
              {DRAFT_NOTICE}
            </p>
            <AgreementPreview agreement={agreement} />
          </>
        ) : kind ? (
          loading
        ) : (
          <DocumentList choices={choices} started={Object.keys(drafts)} onChoose={choose} />
        )}
      </Pane>
    </main>
  );
}

function Pane({
  label,
  className,
  children,
}: {
  label: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      tabIndex={0}
      className={`bg-desk px-3 py-8 sm:px-8 lg:overflow-y-auto ${className}`}
    >
      {children}
    </section>
  );
}

function useSaveState(id: string | undefined): SaveState {
  return useSyncExternalStore(
    saver.subscribe,
    () => saver.stateOf(id),
    () => saver.stateOf(undefined),
  );
}

function SaveNote({ status, message }: SaveState) {
  const text = {
    new: "Saves as you go",
    saving: "Saving…",
    saved: "Saved",
    failed: `Not saved. ${message ?? ""}`,
  }[status];
  const isFailed = status === "failed";
  return (
    <span className="flex flex-wrap items-baseline gap-x-3">
      <span role="status" className={isFailed ? "font-semibold text-alert" : "text-muted"}>
        {text}
      </span>
      {isFailed && (
        <button type="button" onClick={() => saver.flush()} className={LINK_STYLE}>
          Try again
        </button>
      )}
    </span>
  );
}

function ViewSwitch({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  const button = (name: View, label: string, className = "") => (
    <button
      type="button"
      aria-pressed={view === name}
      onClick={() => onChange(name)}
      className={`flex-1 rounded-sm px-1 py-1.5 font-semibold whitespace-nowrap text-muted max-sm:text-sm hover:text-ink aria-pressed:bg-white aria-pressed:text-ink ${className}`}
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="View" className="mt-4 flex gap-1 rounded-sm bg-desk p-1">
      {button("chat", "Chat")}
      {button("details", "Edit details")}
      {button("preview", "Preview", "lg:hidden")}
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

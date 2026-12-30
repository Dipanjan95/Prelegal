"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { NONE, type Definition, type Values } from "@/lib/definitions";
import { RESTART_NOTICE } from "@/lib/disclaimer";
import { deleteDocument, listDocuments, type SavedDocument } from "@/lib/documents";
import { saver } from "@/lib/saver";
import { cleanText, initialValues, validate } from "@/lib/values";
import { Dialog } from "./Dialog";
import { Loading, LoadFailed } from "./Loading";
import {
  DELETE_BUTTON_STYLE,
  LINK_STYLE,
  SECONDARY_BUTTON_STYLE,
  SUBMIT_BUTTON_STYLE,
} from "./styles";

export function MyDocuments({ definitions }: { definitions: Definition[] }) {
  const [documents, setDocuments] = useState<SavedDocument[] | "loading" | "failed">("loading");
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [deleting, setDeleting] = useState<SavedDocument | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    setDocuments("loading");
    // The user can come from a document whose last change is still being saved.
    await saver.flush();
    setHasUnsaved(saver.hasUnsaved());
    setDocuments(await listDocuments().catch(() => "failed" as const));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- It is "loading" already.
    void load();
  }, [load]);

  const describe = (document: SavedDocument) => {
    const definition = definitions.find(({ id }) => id === document.kind)!;
    const values: Values = {
      ...initialValues(definition, document.startedOn),
      ...document.edits,
    };
    const parties = describeParties(values);
    return {
      name: definition.name,
      parties,
      title: parties ? `${definition.name} for ${parties}` : definition.name,
      left: Object.keys(validate(definition, values)).length,
    };
  };

  return (
    <main className="flex-1 bg-desk px-4 py-8 sm:px-8 sm:py-12 lg:overflow-y-auto">
      <div className="mx-auto max-w-4xl">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1
              ref={heading}
              tabIndex={-1}
              className="font-heading text-3xl font-semibold outline-none"
            >
              My documents
            </h1>
            <p className="mt-1 max-w-prose text-muted">
              These are drafts. Have a lawyer review each one before you sign it.
            </p>
          </div>
          {Array.isArray(documents) && documents.length > 0 && <NewDocumentLink />}
        </div>

        {hasUnsaved && (
          <div role="alert" className="mb-6 border-l-8 border-alert bg-white px-5 py-4">
            <p className="font-semibold">Your last changes aren’t saved.</p>
            <p className="mb-2">They stay here until you close this tab.</p>
            <button type="button" onClick={load} className={LINK_STYLE}>
              Try to save them again
            </button>
          </div>
        )}
        {documents === "loading" && <Loading what="your documents" />}
        {documents === "failed" && <LoadFailed what="Your documents" onRetry={load} />}
        {Array.isArray(documents) && documents.length === 0 && (
          <div className="border-l-8 border-blueback bg-white px-6 py-10 sm:px-10">
            <h2 className="font-heading text-2xl font-semibold">Start your first document</h2>
            <p className="mt-2 mb-6 max-w-prose text-muted">
              Tell the AI what you need, or choose from {definitions.length} kinds of
              agreement. Your work is saved here as you go.
            </p>
            <NewDocumentLink />
          </div>
        )}
        {Array.isArray(documents) && documents.length > 0 && (
          <ul aria-label="Documents" className="space-y-3">
            {documents.map((document) => {
              const { name, title, parties, left } = describe(document);
              return (
                <li
                  key={document.id}
                  className="flex flex-wrap items-center gap-x-6 gap-y-3 border-l-8 border-blueback bg-white px-5 py-4"
                >
                  <div className="min-w-0 flex-1 basis-72">
                    <h2 className="font-heading text-lg font-semibold">
                      <Link
                        href={`/create/?id=${document.id}`}
                        className="hover:underline hover:underline-offset-2"
                      >
                        {name}
                      </Link>
                    </h2>
                    <p className="wrap-anywhere">{parties || "No companies yet"}</p>
                    <p className="mt-1 text-sm text-muted">
                      Changed {formatTime(document.updatedAt)}
                    </p>
                  </div>
                  <p className="text-sm">
                    {left === 0 ? (
                      "Ready to download"
                    ) : (
                      <mark className="bg-highlight px-1.5 py-0.5 text-ink">
                        Incomplete: {left} {left === 1 ? "detail" : "details"} left
                      </mark>
                    )}
                  </p>
                  <div className="flex items-center gap-4">
                    <Link
                      href={`/create/?id=${document.id}`}
                      aria-label={`Open the ${title}`}
                      className={SECONDARY_BUTTON_STYLE}
                    >
                      Open
                    </Link>
                    <button
                      type="button"
                      onClick={() => setDeleting(document)}
                      aria-label={`Delete the ${title}`}
                      className={LINK_STYLE}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-8 text-sm text-muted">{RESTART_NOTICE}</p>
      </div>
      {deleting && (
        <DeleteDialog
          document={deleting}
          title={describe(deleting).title}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            setHasUnsaved(saver.hasUnsaved());
            // The button that opened the dialog is gone too.
            heading.current?.focus();
            setDocuments((current) =>
              Array.isArray(current) ? current.filter(({ id }) => id !== deleting.id) : current,
            );
          }}
        />
      )}
    </main>
  );
}

function NewDocumentLink() {
  return (
    <Link href="/create/" className={`${SUBMIT_BUTTON_STYLE} inline-block`}>
      New document
    </Link>
  );
}

function DeleteDialog({
  document,
  title,
  onClose,
  onDeleted,
}: {
  document: SavedDocument;
  title: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState("");

  async function handleDelete() {
    setIsDeleting(true);
    try {
      await saver.remove(document.id, () => deleteDocument(document.id).catch(ignoreMissing));
      onDeleted();
    } catch {
      setIsDeleting(false);
      setError("The document couldn’t be deleted. Try again.");
    }
  }

  return (
    // It is too late to keep the document once it is being deleted.
    <Dialog title="Delete this document?" onCancel={isDeleting ? undefined : onClose}>
      <p className="mt-2 mb-6 wrap-anywhere">
        You can’t get the {title} back.
      </p>
      <p role="alert" className="text-sm font-semibold text-alert">
        {error && <span className="mb-4 block">{error}</span>}
      </p>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={isDeleting}
          onClick={handleDelete}
          className={DELETE_BUTTON_STYLE}
        >
          {isDeleting ? "Deleting…" : "Delete document"}
        </button>
        <button
          type="button"
          disabled={isDeleting}
          onClick={onClose}
          className={SECONDARY_BUTTON_STYLE}
        >
          Keep it
        </button>
      </div>
    </Dialog>
  );
}

/** A document can already be gone, if the user deleted it in another tab. */
function ignoreMissing(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 404) throw error;
}

function describeParties({ party1Company, party2Company }: Values): string {
  const companies = [party1Company, party2Company]
    .map((company) => cleanText(company ?? ""))
    .filter((company) => company && company !== NONE);
  return companies.join(" and ");
}

function formatTime(isoTime: string): string {
  return new Date(isoTime).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" });
}

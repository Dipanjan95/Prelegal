"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import type { AgreementTemplate } from "@/lib/agreement";
import { fetchTemplate, getDocument, type Draft } from "@/lib/documents";
import { saver } from "@/lib/saver";
import { AgreementCreator } from "./AgreementCreator";
import type { DocumentChoice } from "./DocumentList";
import { Loading, LoadFailed } from "./Loading";
import { SECONDARY_BUTTON_STYLE } from "./styles";

export type OpenedDocument = { draft: Draft; template: AgreementTemplate };

/** Starts a new document, or opens the saved one in the address. */
export function Editor({ choices }: { choices: DocumentChoice[] }) {
  const params = useSearchParams();
  // The address changes when a new document is saved, but the page stays the same.
  const [id] = useState(() => params.get("id"));
  const [opened, setOpened] = useState<OpenedDocument | "loading" | "failed" | "missing">(
    "loading",
  );

  const load = useCallback(async (id: string) => {
    setOpened("loading");
    try {
      await saver.flush();
      const draft = saver.open(await getDocument(id));
      setOpened({ draft, template: await fetchTemplate(draft.kind) });
    } catch (error) {
      // An id that isn't one gives 422.
      const isMissing = error instanceof ApiError && [404, 422].includes(error.status);
      setOpened(isMissing ? "missing" : "failed");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- It is "loading" already.
    if (id) void load(id);
  }, [id, load]);

  if (!id) return <AgreementCreator choices={choices} />;
  if (typeof opened === "object") {
    return <AgreementCreator choices={choices} opened={opened} />;
  }
  return (
    <main className="flex-1 bg-desk px-5 py-16">
      {opened === "loading" && <Loading what="the document" />}
      {opened === "failed" && <LoadFailed what="The document" onRetry={() => load(id)} />}
      {opened === "missing" && (
        <div className="mx-auto max-w-md text-center">
          <h1 className="font-heading text-2xl font-semibold">This document doesn’t exist</h1>
          <p className="mt-2 mb-6 text-muted">
            It was deleted, or Prelegal restarted and erased it.
          </p>
          <Link href="/my-documents/" className={`${SECONDARY_BUTTON_STYLE} inline-block`}>
            Go to My documents
          </Link>
        </div>
      )}
    </main>
  );
}

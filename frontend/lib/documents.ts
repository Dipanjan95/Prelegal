import type { AgreementTemplate } from "./agreement";
import { ApiError, request } from "./api";
import type { Values } from "./definitions";
import { cleanText } from "./values";

/** An agreement that the user is working on. */
export type Draft = {
  id: string;
  /** The id of its definition, such as "pilot". */
  kind: string;
  /** The details that the user gave. Prelegal's suggestions aren't among them. */
  edits: Values;
  /** The date for details that default to today, so that they don't change later. */
  startedOn: string;
};

export type SavedDocument = Draft & { updatedAt: string };

export const listDocuments = () => request<SavedDocument[]>("GET", "/documents");
export const getDocument = (id: string) =>
  request<SavedDocument>("GET", `/documents/${encodeURIComponent(id)}`);
export const deleteDocument = (id: string) => request<void>("DELETE", `/documents/${id}`);

/** The backend doesn't accept longer details. The form says which one is too long. */
const MAX_DETAIL_LENGTH = 20_000;

export async function saveDraft({ id, kind, edits, startedOn }: Draft): Promise<void> {
  if (Object.values(edits).some((value) => value.length > MAX_DETAIL_LENGTH)) {
    throw new ApiError(422, "One of the details is too long. Shorten it in Edit details.");
  }
  await request<void>("PUT", `/documents/${id}`, { kind, edits, startedOn });
}

/** Makes a draft with the changes. The first change starts a new one. */
export function changeDraft(
  draft: Draft | undefined,
  kind: string,
  changes: Values,
  today: string,
): Draft {
  const before = draft ?? { id: crypto.randomUUID(), kind, edits: {}, startedOn: today };
  return { ...before, edits: { ...before.edits, ...changes } };
}

export function hasDetails({ edits }: Draft): boolean {
  return Object.values(edits).some((value) => cleanText(value) !== "");
}

/** Loads the text of an agreement, and what to ask for. */
export async function fetchTemplate(kind: string): Promise<AgreementTemplate> {
  const response = await fetch(`/documents/${kind}.json`);
  if (!response.ok) throw new Error(`Loading the agreement failed: ${response.status}`);
  return response.json();
}

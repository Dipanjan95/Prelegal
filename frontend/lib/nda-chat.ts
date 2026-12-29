import {
  FIELD_LABELS,
  findTextErrors,
  formatDate,
  formatYears,
  termOf,
  validate,
  type FieldId,
  type NdaValues,
} from "./nda-values";

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type ChatReply = {
  reply: string;
  /** The new values that the AI found in the user's message. */
  updates: Partial<NdaValues>;
  /** Fields for which the AI gave a value that can't be used. */
  rejected: FieldId[];
};

/** A failure with a message for the user. */
export class ChatError extends Error {}

/** The AI sees this many messages. The values carry what came before them. */
const MAX_MESSAGES = 20;
/** The backend doesn't accept longer messages or values. */
const MAX_MESSAGE_LENGTH = 10_000;
const MAX_VALUE_LENGTH = 20_000;

const UNREACHABLE = "Prelegal couldn’t reach the AI. Check your connection and try again.";

/** Sends the conversation to the AI, along with the state of the NDA. */
export async function askAi(
  messages: ChatMessage[],
  values: NdaValues,
  edits: Partial<NdaValues>,
  today: string,
): Promise<ChatReply> {
  const fields = Object.keys(values) as FieldId[];
  if (messages.at(-1)!.content.length > MAX_MESSAGE_LENGTH) {
    throw new ChatError("That message is too long. Split it into shorter ones.");
  }
  const tooLong = fields.find((field) => values[field].length > MAX_VALUE_LENGTH);
  if (tooLong) {
    throw new ChatError(`${FIELD_LABELS[tooLong]} is too long. Shorten it in Edit details.`);
  }

  // Any other value is one that Prelegal suggested.
  const settled = new Set((Object.keys(edits) as FieldId[]).map(termOf));
  const suggested = fields.filter(
    (field) => values[field] && !settled.has(termOf(field)),
  );
  const problems = Object.values(validate(values));

  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: messages.slice(-MAX_MESSAGES),
      today,
      values,
      suggested,
      problems,
    }),
  }).catch(() => null);
  const body = await response?.json().catch(() => null);
  if (response?.ok && body) return body;
  throw new ChatError(typeof body?.detail === "string" ? body.detail : UNREACHABLE);
}

/**
 * Describes the values that were recorded. The user sees this as well as the AI's
 * reply, because the AI can say one thing and record another.
 */
export function describeUpdates(updates: Partial<NdaValues>, before: NdaValues): string[] {
  const values = { ...before, ...updates };
  const errors = findTextErrors(values);
  const fields = new Set((Object.keys(updates) as FieldId[]).map(termOf));
  return [...fields].map(
    (field) => errors[field] ?? `${FIELD_LABELS[field]}: ${describeValue(field, values)}`,
  );
}

function describeValue(field: FieldId, values: NdaValues): string {
  switch (field) {
    case "mndaTerm":
      return values.mndaTerm === "fixed"
        ? formatYears(values.mndaTermYears)
        : "until either party ends it";
    case "confidentialityTerm":
      return values.confidentialityTerm === "fixed"
        ? formatYears(values.confidentialityYears)
        : "forever";
    case "effectiveDate":
      return formatDate(values.effectiveDate);
    default:
      return values[field] || "none";
  }
}

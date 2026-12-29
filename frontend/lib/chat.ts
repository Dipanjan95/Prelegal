import {
  activeFields,
  fieldsOf,
  NONE,
  type Definition,
  type Field,
  type Values,
} from "./definitions";
import {
  cleanText,
  findTextErrors,
  formatDate,
  formatYears,
  neededFields,
  validate,
} from "./values";

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type ChatReply = {
  reply: string;
  /** The agreement that the user is now working on. */
  document: string | null;
  /** The new values that the AI found in the user's messages. */
  updates: Values;
  /** Fields for which the AI gave a value that can't be used. */
  rejected: string[];
};

/** What the user is working on when they send a message. */
export type ChatState = {
  definition: Definition;
  values: Values;
  /** The values that came from the user, and not from Prelegal's suggestions. */
  edits: Values;
};

/** A failure with a message for the user. */
export class ChatError extends Error {}

/** The AI sees this many messages. The values carry what came before them. */
const MAX_MESSAGES = 20;
/** The backend doesn't accept longer messages or values. */
const MAX_MESSAGE_LENGTH = 10_000;
const MAX_VALUE_LENGTH = 20_000;

const UNREACHABLE = "Prelegal couldn’t reach the AI. Check your connection and try again.";

/**
 * Sends the conversation to the AI, along with the state of the agreement.
 * `isNewDocument` asks it to look for details that were given before the user
 * chose the agreement.
 */
export async function askAi(
  messages: ChatMessage[],
  today: string,
  state: ChatState | null,
  isNewDocument: boolean,
): Promise<ChatReply> {
  if (messages.at(-1)!.content.length > MAX_MESSAGE_LENGTH) {
    throw new ChatError("That message is too long. Split it into shorter ones.");
  }

  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: messages.slice(-MAX_MESSAGES),
      today,
      agreement: state && { ...describeState(state), isNew: isNewDocument },
    }),
  }).catch(() => null);
  const body = await response?.json().catch(() => null);
  if (response?.ok && body) return body;
  throw new ChatError(typeof body?.detail === "string" ? body.detail : UNREACHABLE);
}

function describeState({ definition, values, edits }: ChatState) {
  const fields = fieldsOf(definition);
  const tooLong = fields.find(({ id }) => (values[id] ?? "").length > MAX_VALUE_LENGTH);
  if (tooLong) {
    throw new ChatError(`${tooLong.label} is too long. Shorten it in Edit details.`);
  }

  const hasValue = (id: string) => cleanText(values[id] ?? "") !== "";
  const active = activeFields(definition, values);
  return {
    document: definition.id,
    values: Object.fromEntries(Object.entries(values).filter(([id]) => hasValue(id))),
    // Any value that isn't an edit is one that Prelegal suggested.
    suggested: fields
      .filter((field) => hasValue(field.id) && !inputsOf(field).some((id) => id in edits))
      .map((field) => field.id),
    needed: neededFields(definition, values).map((field) => field.id),
    extras: active
      .filter((field) => field.need === "optional" && !hasValue(field.id))
      .map((field) => field.id),
    problems: Object.entries(validate(definition, values))
      .filter(([id]) => hasValue(id))
      .map(([, message]) => message)
      .slice(0, 10),
  };
}

/** The ids of a field's inputs. A term also has one for the number of years. */
export function inputsOf(field: Field): string[] {
  return field.years ? [field.id, field.years] : [field.id];
}

/**
 * Describes the values that were recorded. The user sees this as well as the AI's
 * reply, because the AI can say one thing and record another.
 */
export function describeUpdates(
  definition: Definition,
  updates: Values,
  before: Values,
): string[] {
  const values = { ...before, ...updates };
  const errors = findTextErrors(definition, values);
  return fieldsOf(definition)
    .filter((field) => inputsOf(field).some((id) => id in updates))
    .map((field) => errors[field.id] ?? `${field.label}: ${describeValue(field, values)}`);
}

function describeValue(field: Field, values: Values): string {
  const value = values[field.id];
  if (value === NONE) return `none. ${field.ifNone}`;
  if (field.type === "date" && value) return formatDate(value);
  if (field.years) {
    return value === "fixed" ? formatYears(values[field.years]) : field.openEnded!.words;
  }
  return value || "none";
}

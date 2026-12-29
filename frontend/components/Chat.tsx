import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ChatError, type ChatMessage } from "@/lib/chat";
import { INPUT_STYLE, LABEL_STYLE, SUBMIT_BUTTON_STYLE } from "./styles";

export type ChatAnswer = {
  reply: string;
  /** The name of the agreement, if the AI opened another one. */
  openedDocument?: string;
  /** The name of the agreement, if it isn't the one that is open now. */
  recordedIn?: string;
  /** What was recorded, such as "Governing Law: Delaware", if an agreement is open. */
  recorded?: string[];
  /** The names of the fields that could not be recorded. */
  notRecorded?: string[];
};

type Entry = ChatMessage & Partial<ChatAnswer>;

const GREETING =
  "Hi, I can help you create a legal agreement. What do you need it for? If you already know which agreement you want, tell me its name and the companies involved.";

export function Chat({
  hidden,
  greeting = GREETING,
  onAsk,
}: {
  hidden: boolean;
  greeting?: string;
  onAsk: (messages: ChatMessage[]) => Promise<ChatAnswer>;
}) {
  const [entries, setEntries] = useState<Entry[]>([
    { role: "assistant", content: greeting },
  ]);
  const [draft, setDraft] = useState("");
  const [isWaiting, setIsWaiting] = useState(false);
  const [error, setError] = useState("");
  const [readEntries, setReadEntries] = useState(entries);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  if (!hidden && readEntries !== entries) setReadEntries(entries);

  // The browser forgets the scroll position while the chat is hidden.
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [entries, isWaiting, hidden]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    input.current?.focus();
    const content = draft.trim();
    if (!content || isWaiting) return;

    const asked: Entry[] = [...entries, { role: "user", content }];
    setEntries(asked);
    setDraft("");
    setError("");
    setIsWaiting(true);
    try {
      const answer = await onAsk(asked.map(({ role, content }) => ({ role, content })));
      setEntries([...asked, { role: "assistant", content: answer.reply, ...answer }]);
    } catch (error) {
      if (!(error instanceof ChatError)) throw error;
      // Put the message back, before anything typed since, so it can be sent again.
      setEntries(entries);
      setDraft((current) => (current ? `${content}\n${current}` : content));
      setError(error.message);
    } finally {
      setIsWaiting(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter can also choose a suggestion, when typing in Japanese for example.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

  return (
    <>
      <p role="status" className="text-sm font-semibold">
        {hidden && (isWaiting || error || readEntries !== entries) && (
          <span className="mx-5 mt-4 block border-l-4 border-accent pl-3 sm:mx-8">
            {isWaiting
              ? "The AI is replying…"
              : error || "The AI has replied. Open Chat to see what it recorded."}
          </span>
        )}
      </p>
      <div hidden={hidden} className="flex min-h-0 flex-1 flex-col">
        <div
          ref={log}
          role="log"
          aria-label="Conversation"
          tabIndex={0}
          className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-6 sm:px-8"
        >
          {entries.map((entry, index) => (
            <ChatEntry key={index} entry={entry} />
          ))}
        </div>
        <form onSubmit={handleSubmit} className="border-t border-line/50 px-5 py-4 sm:px-8">
          <p role="status" className="text-sm text-muted">
            {isWaiting && (
              <span className="mb-2 block">The AI is replying. This can take a minute…</span>
            )}
          </p>
          <p role="alert" className="text-sm font-semibold text-alert">
            {error && <span className="mb-2 block">{error}</span>}
          </p>
          <label htmlFor="chat-message" className={LABEL_STYLE}>
            Your message
          </label>
          <div className="flex items-end gap-2">
            <textarea
              id="chat-message"
              ref={input}
              rows={2}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              aria-describedby="chat-privacy"
              className={`${INPUT_STYLE} resize-none`}
            />
            <button type="submit" disabled={isWaiting} className={SUBMIT_BUTTON_STYLE}>
              Send
            </button>
          </div>
          <p id="chat-privacy" className="mt-2 text-sm text-muted">
            The AI is an outside service that may train on what you enter. Leave
            out anything confidential.
          </p>
        </form>
      </div>
    </>
  );
}

function ChatEntry({ entry }: { entry: Entry }) {
  const isUser = entry.role === "user";
  return (
    <div className={isUser ? "ml-8 rounded-sm bg-desk px-4 py-3" : "mr-8"}>
      <p className="text-sm font-semibold text-muted">{isUser ? "You" : "Prelegal AI"}</p>
      <p className="wrap-anywhere whitespace-pre-line">{entry.content}</p>
      {entry.recorded && (
        <div className="mt-3 border-l-4 border-accent pl-3 text-sm">
          {entry.openedDocument && (
            <p className="mb-1 font-semibold">Opened the {entry.openedDocument}</p>
          )}
          {entry.recorded.length > 0 ? (
            <>
              <p className="font-semibold">
                Recorded{entry.recordedIn && ` in the ${entry.recordedIn}`}
              </p>
              <ul className="wrap-anywhere whitespace-pre-line">
                {entry.recorded.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-muted">Nothing new was recorded.</p>
          )}
          {!!entry.notRecorded?.length && (
            <p className="mt-1 font-semibold text-alert">
              Not recorded: {entry.notRecorded.join(", ")}. Check this in Edit details.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

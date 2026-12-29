export type DocumentChoice = { id: string; name: string; summary: string };

/** Lists the agreements, so that the user can choose one without the AI. */
export function DocumentList({
  choices,
  started,
  onChoose,
}: {
  choices: DocumentChoice[];
  /** The agreements that already have some details. */
  started: string[];
  onChoose: (id: string) => void;
}) {
  return (
    <div className="mx-auto max-w-[52rem]">
      <h2 className="font-heading text-xl font-semibold">Agreements you can create</h2>
      <p className="mt-1 mb-5 text-muted">
        Choose one here, or tell the AI in the chat what you need.
      </p>
      <ul className="grid gap-3 xl:grid-cols-2">
        {choices.map(({ id, name, summary }) => (
          <li key={id} className="flex">
            <button
              type="button"
              onClick={() => onChoose(id)}
              className="flex flex-1 flex-col rounded-sm border border-line/50 bg-white px-4 py-3 text-left hover:border-primary"
            >
              <span className="font-semibold">
                {name}
                {started.includes(id) && (
                  <span className="text-sm font-normal text-muted"> (started)</span>
                )}
              </span>
              <span className="mt-1 text-sm text-muted">{summary}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

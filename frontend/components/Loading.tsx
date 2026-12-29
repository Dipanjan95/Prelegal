import { SECONDARY_BUTTON_STYLE } from "./styles";

export function Loading({ what }: { what: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 py-6 text-muted">
      <span
        aria-hidden
        className="size-5 animate-spin rounded-full border-2 border-line/40 border-t-ink motion-reduce:animate-none"
      />
      Loading {what}…
    </div>
  );
}

export function LoadFailed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-md py-6 text-center">
      <p className="font-semibold">{what} couldn’t be loaded.</p>
      <p className="mt-1 mb-4 text-muted">Check your connection and try again.</p>
      <button type="button" onClick={onRetry} className={SECONDARY_BUTTON_STYLE}>
        Try again
      </button>
    </div>
  );
}

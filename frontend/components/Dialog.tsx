import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

/** A dialog over the page. The browser keeps the focus in it and blocks the page. */
export function Dialog({
  title,
  onCancel,
  children,
}: {
  title: string;
  /** Closes the dialog. Without it, the user has to answer. */
  onCancel?: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    // Closing it gives the focus back to the button that opened it.
    return () => element.close();
  }, []);

  function handleClose() {
    // Pressing Escape twice closes a dialog, even if it isn't allowed.
    if (dialog.current?.open) return;
    if (onCancel) onCancel();
    else dialog.current?.showModal();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel?.();
      }}
      onClose={handleClose}
      className="m-auto w-full max-w-md rounded-sm border-t-4 border-accent bg-white p-6 text-ink backdrop:bg-ink/60 max-sm:max-w-[calc(100%-2rem)] sm:p-8"
    >
      <h2 id={titleId} className="font-heading text-2xl font-semibold text-balance">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

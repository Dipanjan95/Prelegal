import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { request } from "@/lib/api";
import { saver } from "@/lib/saver";
import { Dialog } from "./Dialog";
import { DELETE_BUTTON_STYLE, SECONDARY_BUTTON_STYLE } from "./styles";

/** The top of every page for users. Without an email, the account isn't known yet. */
export function AppHeader({ email }: { email?: string }) {
  return (
    <header className="flex h-15 shrink-0 items-center gap-4 border-b-4 border-accent bg-ink px-5 text-white sm:px-8">
      <Link href="/my-documents/" className="font-heading text-xl font-semibold">
        Prelegal
      </Link>
      {email && (
        <>
          <nav aria-label="Main">
            <Link href="/my-documents/" className="font-semibold whitespace-nowrap hover:underline">
              My documents
            </Link>
          </nav>
          <AccountMenu email={email} />
        </>
      )}
    </header>
  );
}

function AccountMenu({ email }: { email: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = (event: Event) => {
      if (!menu.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [isOpen]);

  async function handleSignOut() {
    await saver.flush();
    if (saver.hasUnsaved()) setIsAsking(true);
    else await signOut();
  }

  async function signOut() {
    await request("DELETE", "/auth/session").catch(() => {});
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Loading the site again clears everything that is in memory.
    window.location.assign("/");
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    setIsOpen(false);
    button.current?.focus();
  }

  return (
    <div ref={menu} className="relative ml-auto min-w-0" onKeyDown={handleKeyDown}>
      <button
        ref={button}
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="flex max-w-full items-center gap-2 rounded-sm px-2 py-1 font-semibold hover:bg-white/10"
      >
        <span className="truncate max-sm:hidden">{email}</span>
        <span className="sm:hidden">Account</span>
        <span aria-hidden className={`text-xs ${isOpen ? "rotate-180" : ""}`}>
          ▾
        </span>
      </button>
      {isOpen && (
        <div className="absolute right-0 z-10 mt-2 w-64 rounded-sm border border-line/50 bg-white p-4 text-ink shadow-[0_8px_24px_#03214733]">
          <p className="text-sm text-muted">Signed in as</p>
          <p className="mb-3 font-semibold wrap-anywhere">{email}</p>
          <button
            type="button"
            onClick={handleSignOut}
            className={`${SECONDARY_BUTTON_STYLE} w-full`}
          >
            Sign out
          </button>
        </div>
      )}
      {isAsking && (
        <Dialog title="Sign out without saving?" onCancel={() => setIsAsking(false)}>
          <p className="mt-2 mb-6">Your last changes couldn’t be saved. Signing out loses them.</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={signOut} className={DELETE_BUTTON_STYLE}>
              Sign out anyway
            </button>
            <button
              type="button"
              onClick={() => setIsAsking(false)}
              className={SECONDARY_BUTTON_STYLE}
            >
              Stay signed in
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

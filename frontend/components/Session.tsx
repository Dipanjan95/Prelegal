"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { onSignedOut, request, setPageOwner } from "@/lib/api";
import { saver } from "@/lib/saver";
import { AppHeader } from "./AppHeader";
import { AuthForm, type AuthMode } from "./AuthForm";
import { Dialog } from "./Dialog";
import { Loading, LoadFailed } from "./Loading";
import { LINK_STYLE } from "./styles";

type Session =
  | { status: "loading" | "failed" }
  | { status: "signedIn" | "ended"; email: string };

/**
 * Shows pages only to users who are signed in. If the session ends later, the page
 * stays as it is while the user signs in again, so that no work is lost.
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session>({ status: "loading" });

  const check = useCallback(async () => {
    try {
      const account = await request<{ email: string } | null>("GET", "/auth/session");
      if (!account) return router.replace("/");
      setPageOwner(account.email);
      setSession({ status: "signedIn", email: account.email });
    } catch {
      setSession({ status: "failed" });
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- It waits for the answer.
    void check();
    onSignedOut(() =>
      setSession((current) =>
        current.status === "signedIn" ? { ...current, status: "ended" } : current,
      ),
    );
    return () => onSignedOut(() => {});
  }, [check]);

  useEffect(() => {
    // The Back button can bring back a page as it was before the user signed out.
    const handleShow = (event: PageTransitionEvent) => event.persisted && window.location.reload();
    const handleLeave = (event: BeforeUnloadEvent) => saver.hasUnsaved() && event.preventDefault();
    window.addEventListener("pageshow", handleShow);
    window.addEventListener("beforeunload", handleLeave);
    return () => {
      window.removeEventListener("pageshow", handleShow);
      window.removeEventListener("beforeunload", handleLeave);
    };
  }, []);

  if (!("email" in session)) {
    return (
      <>
        <AppHeader />
        <main className="flex-1 bg-desk px-5 py-16">
          {session.status === "failed" ? (
            <LoadFailed what="Your account" onRetry={check} />
          ) : (
            <Loading what="your account" />
          )}
        </main>
      </>
    );
  }

  const { email } = session;
  function handleSignedInAgain(mode: AuthMode) {
    setSession({ status: "signedIn", email });
    // A new account has none of the documents, also not those that were saved before.
    void (mode === "sign-up" ? saver.saveAgain() : saver.flush());
  }

  return (
    <>
      <AppHeader email={email} />
      {children}
      {session.status === "ended" && <SignInAgain email={email} onDone={handleSignedInAgain} />}
    </>
  );
}

function SignInAgain({
  email,
  onDone,
}: {
  email: string;
  onDone: (mode: AuthMode) => void;
}) {
  const [mode, setMode] = useState<AuthMode>("sign-in");
  return (
    <Dialog title="Sign in again to keep your work">
      <p className="mt-2 mb-6 text-muted">
        Your work is still on this page. If Prelegal restarted, it erased your
        account, and you can create it again here.
      </p>
      <AuthForm key={mode} mode={mode} fixedEmail={email} onDone={() => onDone(mode)} />
      <div className="mt-5 flex flex-wrap justify-between gap-3">
        <button
          type="button"
          onClick={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}
          className={LINK_STYLE}
        >
          {mode === "sign-in" ? "Create the account again" : "Sign in instead"}
        </button>
        {/* Loading the site again clears the work from memory. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className={LINK_STYLE}>
          Leave without saving
        </a>
      </div>
    </Dialog>
  );
}

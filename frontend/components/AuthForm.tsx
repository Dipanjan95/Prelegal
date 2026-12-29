"use client";

import { useId, useState, type FormEvent } from "react";
import { ApiError, request } from "@/lib/api";
import { INPUT_STYLE, LABEL_STYLE, SUBMIT_BUTTON_STYLE } from "./styles";

export type AuthMode = "sign-in" | "sign-up";

const MODES = {
  "sign-in": { path: "/auth/session", button: "Sign in", password: "current-password" },
  "sign-up": { path: "/auth/sign-up", button: "Create account", password: "new-password" },
};

/**
 * Signs the user in, or creates their account. The inputs have no names, so the
 * browser can't put a password in the URL if the form is submitted before the
 * page's JavaScript has loaded.
 */
export function AuthForm({
  mode,
  fixedEmail,
  onDone,
}: {
  mode: AuthMode;
  /** The only account that can sign in, because its work is on the page. */
  fixedEmail?: string;
  onDone: (email: string) => void;
}) {
  const [email, setEmail] = useState(fixedEmail ?? "");
  const [password, setPassword] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const id = useId();
  const { path, button, password: autoComplete } = MODES[mode];

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isSending) return;
    setIsSending(true);
    setError("");
    try {
      const account = await request<{ email: string }>("POST", path, { email, password });
      onDone(account.email);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      setError(error.message);
      setIsSending(false);
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-5">
      {fixedEmail ? (
        <p>
          <span className={LABEL_STYLE}>Email</span> {fixedEmail}
        </p>
      ) : (
        <div>
          <label htmlFor={`${id}-email`} className={LABEL_STYLE}>
            Email
          </label>
          <input
            id={`${id}-email`}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={INPUT_STYLE}
          />
        </div>
      )}
      <div>
        <label htmlFor={`${id}-password`} className={LABEL_STYLE}>
          Password
        </label>
        <input
          id={`${id}-password`}
          type="password"
          autoComplete={autoComplete}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-describedby={mode === "sign-up" ? `${id}-hint` : undefined}
          className={INPUT_STYLE}
        />
        {mode === "sign-up" && (
          <p id={`${id}-hint`} className="mt-1 text-sm text-muted">
            At least 8 characters
          </p>
        )}
      </div>
      <p role="alert" className="text-sm font-semibold text-alert">
        {error}
      </p>
      <button type="submit" disabled={isSending} className={`${SUBMIT_BUTTON_STYLE} w-full`}>
        {isSending ? "One moment…" : button}
      </button>
    </form>
  );
}

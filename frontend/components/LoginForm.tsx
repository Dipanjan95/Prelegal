"use client";

import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { INPUT_STYLE, LABEL_STYLE, SUBMIT_BUTTON_STYLE } from "./styles";

/**
 * A stand-in for signing in: it lets everyone through. The inputs have no names,
 * so the browser can't put a password in the URL if the form is submitted before
 * the page's JavaScript has loaded.
 */
export function LoginForm() {
  const router = useRouter();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    router.push("/create/");
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-6">
      <div>
        <label htmlFor="email" className={LABEL_STYLE}>
          Email
        </label>
        <input id="email" type="email" className={INPUT_STYLE} />
      </div>
      <div>
        <label htmlFor="password" className={LABEL_STYLE}>
          Password
        </label>
        <input id="password" type="password" className={INPUT_STYLE} />
      </div>
      <button type="submit" className={`${SUBMIT_BUTTON_STYLE} w-full`}>
        Sign in
      </button>
    </form>
  );
}

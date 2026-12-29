"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { request } from "@/lib/api";
import { RESTART_NOTICE } from "@/lib/disclaimer";
import { AuthForm, type AuthMode } from "./AuthForm";
import { BackingSheet } from "./BackingSheet";
import { LINK_STYLE } from "./styles";

const TEXTS: Record<AuthMode, { title: string; intro: string; other: ReactNode }> = {
  "sign-in": {
    title: "Sign in",
    intro: "Go back to your agreements, or start a new one.",
    other: (
      <>
        New to Prelegal?{" "}
        <Link href="/sign-up/" className={LINK_STYLE}>
          Create an account
        </Link>
      </>
    ),
  },
  "sign-up": {
    title: "Create your account",
    intro: "Draft an agreement by describing what you need.",
    other: (
      <>
        Already have an account?{" "}
        <Link href="/" className={LINK_STYLE}>
          Sign in
        </Link>
      </>
    ),
  },
};

export function AuthPage({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const { title, intro, other } = TEXTS[mode];

  useEffect(() => {
    request<object | null>("GET", "/auth/session")
      .then((account) => account && router.replace("/my-documents/"))
      // If this doesn't work, signing in shows why.
      .catch(() => {});
  }, [router]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-desk px-4 py-10">
      <p className="font-heading text-4xl font-semibold">Prelegal</p>
      <div className="w-full max-w-md">
        <BackingSheet>
          <div className="px-5 py-8 sm:px-8">
            <h1 className="font-heading text-3xl font-semibold text-balance">{title}</h1>
            <p className="mt-2 mb-6 text-muted">{intro}</p>
            <AuthForm mode={mode} onDone={() => router.replace("/my-documents/")} />
            <p className="mt-6">{other}</p>
          </div>
        </BackingSheet>
      </div>
      <div className="max-w-md space-y-2 text-center text-sm text-balance text-muted">
        {mode === "sign-up" && (
          <p>Everything you create here is a draft. Have a lawyer review it before you sign it.</p>
        )}
        <p>{RESTART_NOTICE}</p>
      </div>
    </main>
  );
}

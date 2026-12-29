import type { Metadata } from "next";
import { AuthPage } from "@/components/AuthPage";

export const metadata: Metadata = { title: { absolute: "Sign in | Prelegal" } };

export default function SignInPage() {
  return <AuthPage mode="sign-in" />;
}

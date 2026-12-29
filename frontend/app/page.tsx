import { LoginForm } from "@/components/LoginForm";

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-desk px-5 py-8">
      <p className="font-heading text-4xl font-semibold text-primary">Prelegal</p>
      <div className="w-full max-w-sm rounded-sm border-t-4 border-accent bg-white px-5 py-8 sm:px-8">
        <h1 className="font-heading text-3xl font-semibold">Sign in</h1>
        <p className="mt-2 mb-8 text-muted">
          Accounts aren’t set up yet, so any details will work. You can also
          leave these blank.
        </p>
        <LoginForm />
      </div>
    </main>
  );
}

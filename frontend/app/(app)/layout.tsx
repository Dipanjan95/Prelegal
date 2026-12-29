import type { ReactNode } from "react";
import { SessionGate } from "@/components/Session";

/** The pages for users who are signed in. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <SessionGate>{children}</SessionGate>
    </div>
  );
}

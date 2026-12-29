import type { ReactNode } from "react";

/** Paper stapled to a lawyer's blue backing sheet. */
export function BackingSheet({ children }: { children: ReactNode }) {
  return (
    <div className="relative bg-blueback px-2 pt-9 pb-2 sm:px-3 sm:pb-3">
      <Staple className="left-1/4" />
      <Staple className="right-1/4" />
      <div className="bg-white">{children}</div>
    </div>
  );
}

function Staple({ className }: { className: string }) {
  return (
    <span
      aria-hidden
      className={`absolute top-4 h-[3px] w-7 rounded-full bg-[#dfe5ee] shadow-[0_1px_1px_#41587c] ${className}`}
    />
  );
}

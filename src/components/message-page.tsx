import type { ReactNode } from "react";
import { MiniBoard } from "./mini-board";

/** A page with one message and one thing to do next. */
export function MessagePage({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center justify-items-start gap-4 px-5 py-10">
      <MiniBoard filled={new Set([12])} className="mb-2 w-28" />
      {children}
    </main>
  );
}

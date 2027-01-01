import type { ReactNode } from "react";

/** A heading above its content on a phone, and beside it on a wide screen. */
export function Split({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[17.5rem_minmax(0,1fr)] lg:gap-12">
      <div className="grid content-start gap-3">{heading}</div>
      <div className="grid min-w-0 content-start gap-4">{children}</div>
    </div>
  );
}

"use client";

import { type ReactNode, useEffect, useRef } from "react";

/** A panel that slides over the page. Render it only while it is open. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref} aria-label={title} onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      className="mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-ticket text-ink sm:my-auto sm:rounded-2xl"
    >
      <div className="grid gap-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <h2>{title}</h2>
          <button type="button" className="-m-2 p-2 font-semibold text-accent" onClick={() => ref.current?.close()}>Close</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

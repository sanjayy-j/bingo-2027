"use client";

import { type ReactNode, useEffect, useRef } from "react";

type Props = {
  title: string;
  /** For a panel whose content has a heading of its own. */
  minor?: boolean;
  onClose: () => void;
  children: ReactNode;
};

/** A panel that slides over the page. Render it only while it is open. */
export function Sheet({ title, minor, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref} aria-label={title} onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      className="sheet mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[var(--radius-sheet)] bg-ticket text-ink sm:my-auto sm:rounded-[var(--radius-sheet)]"
    >
      <div className="grid gap-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <h2 className={minor ? "text-lg text-soft" : ""}>{title}</h2>
          <button type="button" className="-m-3 p-3 font-semibold underline underline-offset-4" onClick={() => ref.current?.close()}>Close</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

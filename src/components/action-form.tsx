"use client";

import { type ReactNode, useActionState } from "react";
import type { Result } from "@/app/actions";

type Props = {
  action: (previous: Result, form: FormData) => Promise<Result>;
  children: ReactNode;
  className?: string;
};

/** A form that shows a server error beside its fields and blocks double taps. */
export function ActionForm({ action, children, className = "grid gap-3" }: Props) {
  const [result, submit, pending] = useActionState(action, null);
  return (
    <form action={submit} className={className}>
      <fieldset disabled={pending} className="contents">{children}</fieldset>
      <p role="alert" className="text-bad empty:hidden">{result?.error}</p>
    </form>
  );
}

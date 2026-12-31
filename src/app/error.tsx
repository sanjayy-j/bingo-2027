"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center justify-items-start gap-4 px-4">
      <h1>This page did not load</h1>
      <p className="text-soft">Your saved goals are safe. Check your connection and try again.</p>
      <button className="btn" onClick={() => retry()}>Try again</button>
    </main>
  );
}

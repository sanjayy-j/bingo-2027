"use client";

import { useEffect } from "react";
import { MessagePage } from "@/components/message-page";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <MessagePage>
      <h1>This page did not load</h1>
      <p className="text-soft">Your saved goals are safe. Check your connection and try again.</p>
      <button className="btn" onClick={() => retry()}>Try again</button>
    </MessagePage>
  );
}

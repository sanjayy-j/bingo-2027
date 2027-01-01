"use client";

import { useState } from "react";

export function CopyLink({ path }: { path: string }) {
  const [message, setMessage] = useState("");

  async function share() {
    const url = `${location.origin}${path}`;
    try {
      if (navigator.share) await navigator.share({ title: "Join my 2027 Bingo group", url });
      else {
        await navigator.clipboard.writeText(url);
        setMessage("Link copied");
      }
    } catch (error) {
      // Closing the share menu is not a problem worth reporting.
      if ((error as Error).name !== "AbortError") setMessage(`Copy this link: ${url}`);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="btn btn-quiet" onClick={share}>Share invite link</button>
      <span role="status" className="break-all text-soft">{message}</span>
    </div>
  );
}

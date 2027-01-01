"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Often enough for a year-long game, and slow enough for a free hosting plan. */
const EVERY = 30_000;

/** Reloads the page's data when something in the group changes. Pauses in the background. */
export function LiveUpdates({ groupId, version }: { groupId: string; version: string }) {
  const router = useRouter();
  useEffect(() => {
    let stopped = false;
    async function check() {
      if (document.hidden) return;
      try {
        const response = await fetch(`/g/${groupId}/version`, { cache: "no-store" });
        if (!stopped && response.ok && (await response.text()) !== version) router.refresh();
      } catch {
        // Offline. The next check tries again.
      }
    }
    const timer = setInterval(check, EVERY);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [groupId, version, router]);
  return null;
}

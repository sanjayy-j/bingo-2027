import Link from "next/link";
import type { ReactNode } from "react";
import { getVersion } from "@/lib/data";
import { LiveUpdates } from "./live-updates";

type Props = {
  back?: { href: string; label: string };
  /** The group to watch for changes while the page is open. */
  live?: string;
  children: ReactNode;
};

export async function Shell({ back, live, children }: Props) {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16">
      <header className="flex min-h-14 items-center justify-between gap-4">
        {back ? (
          <Link href={back.href} className="py-3 font-semibold text-accent">
            <span aria-hidden>← </span>{back.label}
          </Link>
        ) : (
          <Link href="/groups" className="py-3 font-display text-lg font-extrabold">2027 Bingo</Link>
        )}
        <Link href="/settings" className="py-3 text-soft">Settings</Link>
      </header>
      <main className="grid grid-cols-[minmax(0,1fr)] gap-6">{children}</main>
      {live && <LiveUpdates groupId={live} version={await getVersion(live)} />}
    </div>
  );
}

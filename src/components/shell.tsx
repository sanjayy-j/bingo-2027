import Link from "next/link";
import type { ReactNode } from "react";
import { getVersion } from "@/lib/data";
import { GroupNav, type GroupPageName } from "./group-nav";
import { LiveUpdates } from "./live-updates";

type Props = {
  back?: { href: string; label: string };
  /** The group to watch for changes while the page is open. */
  live?: string;
  /** Shows the pages of this group. Name the open one, or leave it out on a friend's card. */
  nav?: { groupId: string; current?: GroupPageName };
  wide?: boolean;
  children: ReactNode;
};

export async function Shell({ back, live, nav, wide, children }: Props) {
  return (
    <div className={`mx-auto w-full px-3 sm:px-6 ${wide ? "max-w-2xl lg:max-w-5xl" : "max-w-2xl"} ${nav ? "pb-[calc(var(--nav-height)+env(safe-area-inset-bottom)+1rem)] lg:pb-12" : "pb-16"}`}>
      <header className={`flex min-h-14 items-center justify-between gap-4 ${nav ? "lg:min-h-28" : ""} ${wide ? "lg:grid lg:grid-cols-[17.5rem_auto_1fr] lg:gap-x-12" : ""}`}>
        {back ? (
          <Link href={back.href} className="min-w-0 truncate py-2.5 font-semibold">
            <span aria-hidden>← </span>{back.label}
          </Link>
        ) : (
          <Link href="/groups" className="py-3 font-display text-xl font-extrabold">2027 Bingo</Link>
        )}
        {nav && <GroupNav {...nav} />}
        <Link href="/settings" className="py-2.5 text-soft lg:text-right">Settings</Link>
      </header>
      <main className="grid grid-cols-[minmax(0,1fr)] gap-6">{children}</main>
      {live && <LiveUpdates groupId={live} version={await getVersion(live)} />}
    </div>
  );
}

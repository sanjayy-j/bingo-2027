import type { Metadata } from "next";
import Link from "next/link";
import { createGroup } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { CardSummary } from "@/components/card-summary";
import { MiniBoard } from "@/components/mini-board";
import { Shell } from "@/components/shell";
import { getGroups, getMyCards, getOwnSquares } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your groups" };

const CARD_TEXT = { none: "Card not started", draft: "Card in draft", locked: "Card locked" };

export default async function GroupsPage() {
  await requireUser();
  const [groups, cards] = await Promise.all([getGroups(), getMyCards()]);
  const squares = await Promise.all(cards.map(getOwnSquares));
  return (
    <Shell wide>
      <h1>Your groups</h1>
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12">
        {groups.length > 0 ? (
          <ul className="grid gap-1">
            {groups.map((group) => (
              <li key={group.id} className="bg-ticket">
                <Link href={`/g/${group.id}`} className="row-link flex min-h-20 items-center justify-between gap-4 p-4">
                  <span className="min-w-0">
                    <span className="block font-display text-xl leading-tight font-bold [overflow-wrap:anywhere]">{group.name}</span>
                    <span className="text-soft">
                      {group.memberCount} {group.memberCount === 1 ? "player" : "players"}, {CARD_TEXT[group.cardStatus].toLowerCase()}
                    </span>
                  </span>
                  <span aria-hidden className="text-xl">→</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex items-center gap-5">
            <MiniBoard filled={new Set([0, 1, 7, 12, 18])} className="w-28" />
            <p className="text-lg leading-snug">You are not in a group yet. Create one below, or open an invite link from a friend.</p>
          </div>
        )}
        {cards.length > 0 && (
          <section className="grid gap-3 lg:row-span-2">
            <div className="grid gap-1">
              <h2>{cards.length === 1 ? "Your card" : "Your cards"}</h2>
              {cards.some((c) => c.status === "locked") && <p className="text-soft">Mark a goal as done here once, and it counts in every group that uses the card.</p>}
            </div>
            <ul className="grid gap-1">
              {cards.map((card, i) => (
                <li key={card.id} className="bg-ticket">
                  <Link href={`/g/${card.groups[0].id}/card`} className="row-link block p-4">
                    <CardSummary card={card} squares={squares[i]} large={cards.length === 1} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="grid gap-3">
          <h2>Create a group</h2>
          <ActionForm action={createGroup}>
            <label className="grid gap-1.5 font-medium">
              Group name
              <input className="field font-normal" name="name" required maxLength={50} autoComplete="off" />
            </label>
            <button className={`btn justify-self-start ${groups.length > 0 ? "btn-quiet" : ""}`}>Create group</button>
          </ActionForm>
        </section>
      </div>
    </Shell>
  );
}

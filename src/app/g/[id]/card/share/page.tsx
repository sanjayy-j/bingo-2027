import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { shareCard } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { CardSummary } from "@/components/card-summary";
import { Shell } from "@/components/shell";
import { getMyCard, getMyCards, getOwnSquares } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Use a card you already have" };

export default async function ShareCardPage({ params }: PageProps<"/g/[id]/card/share">) {
  await requireUser();
  const { id } = await params;
  const [card, cards] = await Promise.all([getMyCard(id), getMyCards()]);
  const others = cards.filter((c) => !c.isOver && !c.groups.some((g) => g.id === id));
  if (card.status === "locked" || others.length === 0) redirect(`/g/${id}`);
  const squares = await Promise.all(others.map(getOwnSquares));
  const replaces = card.goals.length > 0 && card.groups.length < 2;
  return (
    <Shell back={{ href: `/g/${id}`, label: card.groupName }}>
      <div className="grid gap-2">
        <h1>Use a card you already have</h1>
        <p className="text-soft">
          The same card will count in both groups, so you mark each goal as done only once. Everyone here will see its goals, notes and photos once it is locked.
        </p>
      </div>
      {replaces && (
        <p className="notice">
          This deletes your draft in {card.groupName}, which has {card.goals.length} {card.goals.length === 1 ? "goal" : "goals"}.
        </p>
      )}
      <ul className="grid gap-4">
        {others.map((c, i) => (
          <li key={c.id} className="ticket grid gap-3">
            <CardSummary card={c} squares={squares[i]} />
            {c.hiddenFromSome > 0 && (
              <p className="bg-ball-3 px-3 py-2 text-tile-ink">
                {c.hiddenFromSome === 1 ? "1 goal is" : `${c.hiddenFromSome} goals are`} hidden only from some of your other groups. {c.status === "locked" ? "People here will be able to read" : "Once you lock the card, people here can read"} {c.hiddenFromSome === 1 ? "it" : "them"} unless you first hide {c.hiddenFromSome === 1 ? "it" : "them"} from everyone.
              </p>
            )}
            <ActionForm action={shareCard}>
              <input type="hidden" name="group" value={id} />
              <input type="hidden" name="card" value={c.id} />
              <button className="btn justify-self-start">Use this card</button>
            </ActionForm>
          </li>
        ))}
      </ul>
      <section className="grid gap-2">
        <h2>Good to know</h2>
        <ul className="grid list-disc gap-1 pl-5">
          <li>A locked card stays shared for the rest of the game.</li>
          <li>Changing a goal on a locked card needs a yes from every player in every group that uses it.</li>
          <li>If one group rejects a goal in a challenge, it stops counting in all of them.</li>
        </ul>
      </section>
    </Shell>
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PlayCard } from "@/components/play-card";
import { Shell } from "@/components/shell";
import { getPlayerCard } from "@/lib/data";
import { list } from "@/lib/text";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your card" };

export default async function CardPage({ params }: PageProps<"/g/[id]/card">) {
  await requireUser();
  const { id } = await params;
  const card = await getPlayerCard(id);
  if (card.status !== "locked") redirect(`/g/${id}/card/edit`);
  return (
    <Shell wide back={{ href: `/g/${id}`, label: card.groupName }} live={id} nav={{ groupId: id, current: "card" }}>
      <PlayCard groupId={id} card={card}>
        <h1 className="text-xl">Your card</h1>
        {card.isOver
          ? <p className="text-soft">The game has ended, so this card is final.</p>
          : card.goals.every((g) => !g.completedAt) && <p className="text-soft">Tap a square to read the goal or mark it as done.</p>}
        {card.groups.length > 1 && (
          <p className="text-soft [overflow-wrap:anywhere]">
            Shared by {list(card.groups.map((g) => g.name))}. What you mark here counts in all of them.
          </p>
        )}
      </PlayCard>
    </Shell>
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PlayCard } from "@/components/play-card";
import { Shell } from "@/components/shell";
import { getPlayerCard } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "A friend’s card" };

export default async function PlayerPage({ params }: PageProps<"/g/[id]/player/[player]">) {
  await requireUser();
  const { id, player } = await params;
  const card = await getPlayerCard(id, player);
  if (card.isMine) redirect(`/g/${id}/card`);
  return (
    <Shell back={{ href: `/g/${id}`, label: card.groupName }} live={id}>
      <h1 className="[overflow-wrap:anywhere]">{card.playerName}’s card</h1>
      {card.status === "locked" ? (
        <PlayCard groupId={id} card={card} />
      ) : (
        <p>{card.playerName} has not locked a card yet. You can see the goals here once it is locked.</p>
      )}
    </Shell>
  );
}

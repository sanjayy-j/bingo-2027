import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LockedCard } from "@/components/locked-card";
import { Shell } from "@/components/shell";
import { getMyCard } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your card" };

export default async function CardPage({ params }: PageProps<"/g/[id]/card">) {
  await requireUser();
  const { id } = await params;
  const card = await getMyCard(id);
  if (card.status !== "locked") redirect(`/g/${id}/card/edit`);
  return (
    <Shell back={{ href: `/g/${id}`, label: card.groupName }}>
      <div className="grid gap-2">
        <h1>Your card</h1>
        <p className="text-soft">Locked in. Tap a square to read the full goal.</p>
      </div>
      <LockedCard groupId={id} goals={card.goals} />
    </Shell>
  );
}

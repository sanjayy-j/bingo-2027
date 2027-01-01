import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CardBuilder } from "@/components/card-builder";
import { Shell } from "@/components/shell";
import { getMyCard } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { fitToLayout } from "@/lib/game/card";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Build your card" };

export default async function EditCardPage({ params }: PageProps<"/g/[id]/card/edit">) {
  await requireUser();
  const { id } = await params;
  const card = await getMyCard(id);
  if (card.status === "locked") redirect(`/g/${id}/card`);
  if (new Date(card.endsAt) < new Date()) redirect(`/g/${id}`);
  const { slots, leftOver } = fitToLayout(card.goals);
  return (
    <Shell back={{ href: `/g/${id}`, label: card.groupName }}>
      <div className="grid gap-2">
        <h1>Build your card</h1>
        <p className="text-soft">Everyone gets the same layout. You choose the goals.</p>
      </div>
      <CardBuilder groupId={id} saved={slots} leftOver={leftOver} deadline={formatDate(card.lockDeadline)} />
    </Shell>
  );
}

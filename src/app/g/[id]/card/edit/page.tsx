import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CardBuilder } from "@/components/card-builder";
import { Shell } from "@/components/shell";
import { getMyCard } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { GRID_SIZE } from "@/lib/game/card";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Build your card" };

export default async function EditCardPage({ params }: PageProps<"/g/[id]/card/edit">) {
  await requireUser();
  const { id } = await params;
  const card = await getMyCard(id);
  if (card.status === "locked") redirect(`/g/${id}/card`);
  const slots = Array.from({ length: GRID_SIZE }, (_, i) => card.goals.find((g) => g.position === i) ?? null);
  return (
    <Shell back={{ href: `/g/${id}`, label: card.groupName }}>
      <h1>Build your card</h1>
      <CardBuilder groupId={id} saved={slots} deadline={formatDate(card.lockDeadline)} />
    </Shell>
  );
}

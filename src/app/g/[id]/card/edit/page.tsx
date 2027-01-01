import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { separateCard } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { CardBuilder } from "@/components/card-builder";
import { Shell } from "@/components/shell";
import { getMyCard } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { fitToLayout } from "@/lib/game/card";
import { list } from "@/lib/text";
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
    <Shell wide back={{ href: `/g/${id}`, label: card.groupName }} nav={{ groupId: id, current: "card" }}>
      <CardBuilder groupId={id} sharedBy={card.groups.length > 1 ? list(card.groups.map((g) => g.name)) : null} saved={slots} leftOver={leftOver} deadline={formatDate(card.lockDeadline)}>
        <div className="grid gap-2">
          <h1>Build your card</h1>
          <p className="text-soft">Everyone gets the same layout. You choose the goals.</p>
        </div>
        {card.groups.length > 1 && (
          <div className="grid gap-2 bg-ticket p-4">
            <p className="[overflow-wrap:anywhere]">This draft is shared by {list(card.groups.map((g) => g.name))}. Changes show up in all of them.</p>
            <ActionForm action={separateCard}>
              <input type="hidden" name="group" value={id} />
              <button className="btn btn-quiet justify-self-start">Make a separate copy for {card.groupName}</button>
            </ActionForm>
          </div>
        )}
      </CardBuilder>
    </Shell>
  );
}

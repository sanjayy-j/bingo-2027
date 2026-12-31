import type { Metadata } from "next";
import Link from "next/link";
import { setDeadline } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { Leaderboard } from "@/components/leaderboard";
import { Shell } from "@/components/shell";
import { getGroup, getLeaderboard } from "@/lib/data";
import { formatDate, toDateInput } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Group" };

const BUTTON = { none: "Start your card", draft: "Finish your card", locked: "See your card" };

export default async function GroupPage({ params }: PageProps<"/g/[id]">) {
  await requireUser();
  const { id } = await params;
  const [group, standings] = await Promise.all([getGroup(id), getLeaderboard(id)]);
  const me = group.members.find((m) => m.isMe)!;

  return (
    <Shell back={{ href: "/groups", label: "Groups" }}>
      <div className="grid gap-2">
        <h1>{group.name}</h1>
        <p className="text-soft">
          {me.cardStatus !== "locked" && `Lock your card by ${formatDate(group.lockDeadline)}. `}
          The game ends on {formatDate(group.endsAt)}.
        </p>
      </div>

      {group.requestsToAnswer > 0 && (
        <Link href={`/g/${group.id}/requests`} className="rounded-lg bg-ball-3 px-4 py-3 font-semibold text-[#16213a]">
          {group.requestsToAnswer === 1 ? "1 edit needs" : `${group.requestsToAnswer} edits need`} your answer
        </Link>
      )}

      <Link href={`/g/${group.id}/card`} className="btn justify-self-start">{BUTTON[me.cardStatus]}</Link>

      <section className="ticket grid gap-3">
        <h2>Leaderboard</h2>
        <Leaderboard groupId={group.id} standings={standings} />
        <details>
          <summary className="py-2 font-semibold text-accent">How places are decided</summary>
          <ol className="mt-1 grid list-decimal gap-1 pl-5">
            <li>Most finished lines.</li>
            <li>Then most points. A finished goal is worth its difficulty, so a 4 gives 4 points.</li>
            <li>Then whoever reached their number of lines first.</li>
          </ol>
        </details>
        {group.members.length < 10 && <CopyLink path={`/join/${group.inviteCode}`} />}
      </section>

      <Link href={`/g/${group.id}/requests`} className="justify-self-start py-2 font-semibold text-accent">
        Edits to locked cards
      </Link>

      {group.isOwner && (
        <details>
          <summary className="py-2 font-semibold text-accent">Change the locking deadline</summary>
          <ActionForm action={setDeadline} className="mt-2 grid justify-items-start gap-3">
            <input type="hidden" name="group" value={group.id} />
            <label className="grid gap-1.5 font-medium">
              Last day to lock a card
              <input
                key={group.lockDeadline} className="field font-normal" type="date" name="date" required
                defaultValue={toDateInput(group.lockDeadline)} max={toDateInput(group.endsAt)}
              />
            </label>
            <button className="btn btn-quiet">Save deadline</button>
          </ActionForm>
        </details>
      )}
    </Shell>
  );
}

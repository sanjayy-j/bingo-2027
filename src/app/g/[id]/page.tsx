import type { Metadata } from "next";
import Link from "next/link";
import { setDeadline } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { ActivityList } from "@/components/activity";
import { CopyLink } from "@/components/copy-link";
import { Leaderboard } from "@/components/leaderboard";
import { Shell } from "@/components/shell";
import { getActivity, getBoards, getChallenges, getGroup, getLeaderboard, getMyCards } from "@/lib/data";
import { formatDate, toDateInput } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Group" };

const BUTTON = { none: "Start your card", draft: "Finish your card", locked: "See your card" };

export default async function GroupPage({ params }: PageProps<"/g/[id]">) {
  await requireUser();
  const { id } = await params;
  const [group, standings, challenges, activity, cards] = await Promise.all([
    getGroup(id), getLeaderboard(id), getChallenges(id), getActivity(id, 5), getMyCards(),
  ]);
  const toVoteOn = challenges.filter((c) => c.status === "open" && !c.isMyGoal && c.myVote === null).length;
  const againstMe = challenges.filter((c) => c.status === "open" && c.isMyGoal).length;
  const me = group.members.find((m) => m.isMe)!;

  const boards = await getBoards(id, standings);

  return (
    <Shell wide back={{ href: "/groups", label: "Groups" }} live={id} nav={{ groupId: id, current: "group" }}>
      <div className="grid gap-2">
        <h1 className="text-5xl leading-none [overflow-wrap:anywhere]">{group.name}</h1>
        <p className="text-soft">
          {me.cardStatus !== "locked" && !group.isOver && `Lock your card by ${formatDate(group.lockDeadline)}. `}
          The game {group.isOver ? "ended" : "ends"} on {formatDate(group.endsAt)}.
        </p>
      </div>

      {!group.isOver && group.requestsToAnswer + toVoteOn + againstMe > 0 && (
        <div className="grid gap-1">
          {group.requestsToAnswer > 0 && (
            <Link href={`/g/${group.id}/requests`} className="notice">
              {group.requestsToAnswer === 1 ? "1 edit needs" : `${group.requestsToAnswer} edits need`} your answer
            </Link>
          )}
          {toVoteOn + againstMe > 0 && (
            <Link href={`/g/${group.id}/challenges`} className="notice">
              {toVoteOn > 0
                ? `${toVoteOn === 1 ? "1 challenge needs" : `${toVoteOn} challenges need`} your vote`
                : againstMe === 1 ? "One of your goals has been challenged" : `${againstMe} of your goals have been challenged`}
            </Link>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {group.isOver && <Link href={`/g/${group.id}/results`} className="btn">See the final results</Link>}
        {(!group.isOver || me.cardStatus === "locked") && (
          <Link href={`/g/${group.id}/card`} className={`btn ${group.isOver ? "btn-quiet" : ""}`}>{BUTTON[me.cardStatus]}</Link>
        )}
        {!group.isOver && me.cardStatus !== "locked" && cards.some((c) => !c.isOver && !c.groups.some((g) => g.id === id)) && (
          <Link href={`/g/${group.id}/card/share`} className="btn btn-quiet">Use a card you already have</Link>
        )}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="ticket grid gap-2 px-0">
          <h2 className="px-4">Leaderboard</h2>
          <Leaderboard groupId={group.id} standings={standings} boards={boards} />
          <details className="px-4">
            <summary className="font-semibold">How places are decided</summary>
            <ol className="mb-2 grid list-decimal gap-1 pl-5">
              <li>Most finished lines.</li>
              <li>Then most points. A finished goal is worth its difficulty, so a 4 gives 4 points.</li>
              <li>Then whoever reached their number of lines first.</li>
            </ol>
          </details>
          {group.members.length < 10 && !group.isOver && <div className="px-4"><CopyLink path={`/join/${group.inviteCode}`} /></div>}
        </section>

        <div className="grid gap-6">
          {activity.length > 0 && (
            <section className="grid gap-1">
              <h2>Latest</h2>
              <ActivityList groupId={group.id} items={activity} short />
              <Link href={`/g/${group.id}/activity`} className="link justify-self-start py-2.5">See all activity</Link>
            </section>
          )}
          <section className="grid">
            <h2 className="sr-only">More</h2>
            <Link href={`/g/${group.id}/requests`} className="link justify-self-start py-2.5">Edits to locked cards</Link>
            {group.isOwner && !group.isOver && (
              <details>
                <summary className="font-semibold">Change the locking deadline</summary>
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
          </section>
        </div>
      </div>
    </Shell>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { answerChallenge } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { GoalBand } from "@/components/goal-band";
import { ProofPhoto } from "@/components/proof-photo";
import { Shell } from "@/components/shell";
import { Split } from "@/components/split";
import { type Challenge, getChallenges, getGroup } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Challenges" };

const RESULT = { open: "Open", accepted: "Accepted", rejected: "Rejected" };

/** How many players must reject a goal before it stops counting. */
const majority = (voters: number) => Math.floor(voters / 2) + 1;

/** One box for each player who can vote: a cross to reject, a tick to accept, empty while waiting. */
function Votes({ accepts, rejects, voters }: { accepts: number; rejects: number; voters: number }) {
  return (
    <div aria-hidden className="flex gap-1">
      {Array.from({ length: voters }, (_, i) => {
        const vote = i < rejects ? "✕" : i >= voters - accepts ? "✓" : "";
        return <span key={i} className={`grid h-8 max-w-16 flex-1 place-items-center font-bold ${vote === "✕" ? "bg-ink text-page" : vote ? "bg-ball-1 text-tile-ink" : "bg-page"}`}>{vote}</span>;
      })}
    </div>
  );
}

function Answer({ group, challenge: c }: { group: string; challenge: Challenge }) {
  const ids = (
    <>
      <input type="hidden" name="group" value={group} />
      <input type="hidden" name="challenge" value={c.id} />
    </>
  );
  if (c.isMyGoal)
    return (
      <p>
        Your goal still counts while your friends decide. <Link href={`/g/${group}/card`} className="link">Add a note or photo</Link> if it helps.
      </p>
    );
  return (
    <ActionForm action={answerChallenge} className="grid gap-3">
      {ids}
      {c.myVote !== null && (
        <p className="text-soft">You voted to {c.myVote ? "accept" : "reject"} this. You can still change your mind.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {c.myVote !== true && <button className="btn" name="answer" value="accept">Accept goal</button>}
        {c.myVote !== false && <button className="btn" name="answer" value="reject">Reject goal</button>}
        {c.isChallenger && <button className="btn btn-quiet" name="answer" value="withdraw">Withdraw challenge</button>}
      </div>
    </ActionForm>
  );
}

export default async function ChallengesPage({ params }: PageProps<"/g/[id]/challenges">) {
  await requireUser();
  const { id } = await params;
  const [group, challenges] = await Promise.all([getGroup(id), getChallenges(id)]);
  return (
    <Shell wide back={{ href: `/g/${id}`, label: group.name }} live={id} nav={{ groupId: id, current: "challenges" }}>
      <Split heading={<>
        <h1>Challenges</h1>
        <p className="text-soft">
          A challenged goal keeps counting unless more than half of the other players reject it. To challenge one, open it on a friend’s card.
        </p>
      </>}>
      {challenges.length === 0 && <p>No one has challenged a goal yet.</p>}
      <ul className="grid gap-4">
        {challenges.map((c) => (
          <li key={c.id} className="ticket grid gap-3 pt-0">
            <GoalBand
              difficulty={c.difficulty} className="-mx-4"
              detail={<span className="flex flex-wrap justify-between gap-x-4"><span>{c.isMyGoal ? "Your goal" : c.playerName}</span><strong>{RESULT[c.status]}</strong></span>}
            >
              {c.text ?? `This is a private goal, so ask ${c.playerName} about it.`}
            </GoalBand>
            {c.note && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{c.note}</p>}
            {c.photo && <ProofPhoto path={c.photo} goal={c.text} />}
            <blockquote>
              <span className="block text-soft">{c.isChallenger ? "You" : c.challengerName} asked</span>
              <span className="text-lg leading-snug font-semibold whitespace-pre-line [overflow-wrap:anywhere]">{c.reason}</span>
            </blockquote>
            <Votes accepts={c.accepts} rejects={c.rejects} voters={c.voters} />
            <p className="text-soft">
              {c.rejects} to reject, {c.accepts} to accept.
              {c.status === "open" && ` It stops counting at ${majority(c.voters)} to reject.`}
            </p>
            {c.status === "open" && !group.isOver && <Answer group={id} challenge={c} />}
          </li>
        ))}
      </ul>
      </Split>
    </Shell>
  );
}

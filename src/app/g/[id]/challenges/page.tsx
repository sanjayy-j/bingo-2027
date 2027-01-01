import type { Metadata } from "next";
import Link from "next/link";
import { answerChallenge } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Ball } from "@/components/ball";
import { ProofPhoto } from "@/components/proof-photo";
import { Shell } from "@/components/shell";
import { type Challenge, getChallenges, getGroup } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Challenges" };

const RESULT = { open: "Open", accepted: "Accepted", rejected: "Rejected" };

/** How many players must reject a goal before it stops counting. */
const majority = (voters: number) => Math.floor(voters / 2) + 1;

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
        Your goal still counts while your friends decide. <Link href={`/g/${group}/card`} className="font-semibold text-accent">Add a note or photo</Link> if it helps.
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
        {c.myVote !== false && <button className="btn btn-quiet" name="answer" value="reject">Reject goal</button>}
        {c.isChallenger && <button className="btn btn-quiet" name="answer" value="withdraw">Withdraw challenge</button>}
      </div>
    </ActionForm>
  );
}

export default async function ChallengesPage({ params }: PageProps<"/g/[id]/challenges">) {
  await requireUser();
  const { id } = await params;
  const [group, challenges] = await Promise.all([getGroup(id), getChallenges(id)]);
  const isOver = new Date(group.endsAt) < new Date();
  return (
    <Shell back={{ href: `/g/${id}`, label: group.name }} live={id}>
      <div className="grid gap-2">
        <h1>Challenges</h1>
        <p className="text-soft">
          A challenged goal keeps counting unless more than half of the other players reject it. To challenge one, open it on a friend’s card.
        </p>
      </div>
      {challenges.length === 0 && <p>No one has challenged a goal yet.</p>}
      <ul className="grid gap-4">
        {challenges.map((c) => (
          <li key={c.id} className="ticket grid gap-3">
            <div className="flex items-center gap-2 font-semibold">
              <Ball difficulty={c.difficulty} />
              <span className="min-w-0 truncate">{c.isMyGoal ? "Your goal" : c.playerName}</span>
              <span className="ml-auto shrink-0 font-normal text-soft">{RESULT[c.status]}</span>
            </div>
            <p className="text-lg [overflow-wrap:anywhere]">{c.text ?? `This is a private goal, so ask ${c.playerName} about it.`}</p>
            {c.note && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{c.note}</p>}
            {c.photo && <ProofPhoto path={c.photo} goal={c.text} />}
            <blockquote className="border-l-4 border-ball-4 pl-3">
              <span className="block text-sm text-soft">{c.isChallenger ? "You" : c.challengerName} asked</span>
              <span className="whitespace-pre-line [overflow-wrap:anywhere]">{c.reason}</span>
            </blockquote>
            <p className="text-soft">
              {c.rejects} to reject, {c.accepts} to accept.
              {c.status === "open" && ` It stops counting at ${majority(c.voters)} to reject.`}
            </p>
            {c.status === "open" && !isOver && <Answer group={id} challenge={c} />}
          </li>
        ))}
      </ul>
    </Shell>
  );
}

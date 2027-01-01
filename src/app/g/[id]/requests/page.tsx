import type { Metadata } from "next";
import { answerRequest } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Ball } from "@/components/ball";
import { Shell } from "@/components/shell";
import { Split } from "@/components/split";
import { type EditRequest, getGroup, getRequests } from "@/lib/data";
import { type Counter, describeCounter } from "@/lib/game/counter";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Edits to locked cards" };

function withCounter(text: string | null, counter: Counter) {
  const words = describeCounter(counter);
  return words ? `${text} (${words})` : text;
}

function progress(r: EditRequest, isOver: boolean) {
  if (r.status === "approved") return "Approved by everyone";
  if (r.status !== "pending") return r.status === "rejected" ? "Rejected" : "Cancelled";
  if (isOver) return "Not settled in time";
  return `${r.approvals} of ${r.needed} approved`;
}

export default async function RequestsPage({ params }: PageProps<"/g/[id]/requests">) {
  await requireUser();
  const { id } = await params;
  const [group, requests] = await Promise.all([getGroup(id), getRequests(id)]);
  return (
    <Shell wide back={{ href: `/g/${id}`, label: group.name }} live={id} nav={{ groupId: id }}>
      <Split heading={<>
        <h1>Edits to locked cards</h1>
        <p className="text-soft">Every other player has to approve an edit, in every group that uses the card. One rejection stops it.</p>
      </>}>
      {requests.length === 0 && <p>No one has asked for an edit yet.</p>}
      <ul className="grid gap-4">
        {requests.map((r) => (
          <li key={r.id} className="ticket grid gap-3">
            <div className="flex items-center gap-2 font-semibold">
              <Ball difficulty={r.difficulty} />
              <span className="min-w-0 truncate">{r.isMine ? "Your goal" : r.playerName}</span>
              <span className="ml-auto shrink-0 font-normal text-soft">{progress(r, group.isOver)}</span>
            </div>
            {r.newText === null ? (
              <p>This is a private goal, so ask {r.playerName} what they want to change.</p>
            ) : (
              <dl className="grid gap-2 [overflow-wrap:anywhere]">
                <div><dt className="text-sm text-soft">Before</dt><dd className="text-soft line-through">{withCounter(r.oldText, { target: r.oldTarget, times: r.oldTimes, per: r.oldPer })}</dd></div>
                <div><dt className="text-sm text-soft">After</dt><dd className="font-display text-xl leading-tight font-bold">{withCounter(r.newText, { target: r.newTarget, times: r.newTimes, per: r.newPer })}</dd></div>
              </dl>
            )}
            {r.status === "pending" && !group.isOver && (
              r.myVote ? <p className="text-soft">You approved this. Waiting for the others.</p> : (
                <ActionForm action={answerRequest} className="flex flex-wrap gap-2">
                  <input type="hidden" name="group" value={id} />
                  <input type="hidden" name="request" value={r.id} />
                  {r.isMine ? (
                    <button className="btn btn-quiet" name="answer" value="cancel">Cancel request</button>
                  ) : (
                    <>
                      <button className="btn" name="answer" value="approve">Approve</button>
                      <button className="btn btn-quiet" name="answer" value="reject">Reject</button>
                    </>
                  )}
                </ActionForm>
              )
            )}
          </li>
        ))}
      </ul>
      </Split>
    </Shell>
  );
}

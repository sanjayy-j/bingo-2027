"use client";

import Link from "next/link";
import { useState } from "react";
import { completeGoal, requestEdit, undoGoal } from "@/app/actions";
import type { PlayedGoal, PlayerCard } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { MAX_GOAL_LENGTH, MAX_NOTE_LENGTH, MAX_TARGET } from "@/lib/game/card";
import { ActionForm } from "./action-form";
import { Ball } from "./ball";
import { Sheet } from "./sheet";

/** A locked card. Only its owner gets the buttons that change it. */
export function PlayCard({ groupId, card }: { groupId: string; card: PlayerCard }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = card.goals.find((g) => g.id === openId);
  const finished = card.lines.filter((l) => l.done === 5);
  const inLine = new Set(finished.flatMap((l) => l.squares));
  const done = card.goals.filter((g) => g.completedAt).length;
  const oneAway = card.lines.filter((l) => l.done === 4).length;

  return (
    <>
      <p role="status" className="text-lg">
        <strong>{finished.length} {finished.length === 1 ? "line" : "lines"}</strong>, {done} of 25 goals done
        {oneAway > 0 && <span className="text-soft">. {oneAway} {oneAway === 1 ? "line needs" : "lines need"} one more goal.</span>}
      </p>
      <div className="grid grid-cols-5 gap-1">
        {card.goals.map((goal) => (
          <button
            key={goal.id} type="button" onClick={() => setOpenId(goal.id)}
            className={`square ${goal.completedAt ? "square-done" : ""} ${inLine.has(goal.position) ? "square-line" : ""}`}
          >
            <span className="flex w-full items-center justify-between">
              <Ball difficulty={goal.difficulty} />
              {goal.completedAt && <span className="square-tick"><span aria-hidden>✓</span><span className="sr-only">Done{inLine.has(goal.position) && ", in a finished line"}</span></span>}
            </span>
            <span className="square-text">{goal.text ?? "Private"}</span>
          </button>
        ))}
      </div>
      {open && (
        <Sheet title={open.completedAt ? "Goal done" : "Goal"} onClose={() => setOpenId(null)}>
          <div className="flex gap-3">
            <Ball difficulty={open.difficulty} />
            <p className="min-w-0 text-lg [overflow-wrap:anywhere]">{open.text ?? "This goal is private."}</p>
          </div>
          {open.target && <p className="text-soft">Target: {open.target.toLocaleString("en-IN")}</p>}
          {open.isPrivate && card.isMine && <p className="text-soft">Private. Your friends see only its difficulty and whether it is done.</p>}
          {open.completedAt && <p className="font-semibold text-good">Done on {formatDate(open.completedAt)}</p>}
          {open.note && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{open.note}</p>}
          {card.isMine && !card.isOver && <Changes groupId={groupId} goal={open} />}
        </Sheet>
      )}
    </>
  );
}

function Changes({ groupId, goal }: { groupId: string; goal: PlayedGoal }) {
  const ids = (
    <>
      <input type="hidden" name="group" value={groupId} />
      <input type="hidden" name="goal" value={goal.id} />
    </>
  );
  if (goal.completedAt)
    return (
      <details>
        <summary className="py-2 font-semibold text-accent">Not done after all?</summary>
        <ActionForm key="undo" action={undoGoal} className="mt-2 grid gap-3">
          {ids}
          <p>This removes the date and the note. You can mark the goal as done again later, with a new date.</p>
          <button className="btn btn-quiet justify-self-start">Undo this goal</button>
        </ActionForm>
      </details>
    );
  if (goal.hasPendingEdit)
    return (
      <p>
        <Link href={`/g/${groupId}/requests`} className="font-semibold text-accent">An edit is waiting for approval</Link>.
        You can mark this goal as done once it is settled.
      </p>
    );
  return (
    <>
      <ActionForm key="complete" action={completeGoal} className="grid gap-3">
        {ids}
        <label className="grid gap-1.5 font-medium">
          {goal.isPrivate ? "Note only you can see (optional)" : "Note for your friends (optional)"}
          <textarea className="field font-normal" name="note" rows={2} maxLength={MAX_NOTE_LENGTH} />
        </label>
        <button className="btn justify-self-start">Mark as done</button>
      </ActionForm>
      <details>
        <summary className="py-2 font-semibold text-accent">Ask to change this goal</summary>
        <ActionForm action={requestEdit} className="mt-2 grid gap-3">
          {ids}
          <label className="grid gap-1.5 font-medium">
            New goal
            <textarea className="field font-normal" name="text" rows={3} required maxLength={MAX_GOAL_LENGTH} defaultValue={goal.text ?? ""} />
          </label>
          <label className="grid gap-1.5 font-medium">
            Target number (optional)
            <input className="field font-normal" name="target" type="number" inputMode="numeric" min={1} max={MAX_TARGET} defaultValue={goal.target ?? ""} />
          </label>
          <button className="btn btn-quiet justify-self-start">Send for approval</button>
        </ActionForm>
      </details>
    </>
  );
}

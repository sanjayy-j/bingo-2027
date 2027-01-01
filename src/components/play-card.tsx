"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useState } from "react";
import { addCounter, challengeGoal, completeGoal, requestEdit, setProgress, undoGoal, updateProof } from "@/app/actions";
import type { PlayedGoal, PlayerCard } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { MAX_GOAL_LENGTH, MAX_REASON_LENGTH, MAX_TARGET } from "@/lib/game/card";
import { celebration } from "@/lib/game/lines";
import { ActionForm } from "./action-form";
import { Ball } from "./ball";
import { FallingBalls } from "./celebration";
import { ProofFields } from "./proof-fields";
import { ProofPhoto } from "./proof-photo";
import { Sheet } from "./sheet";

const number = (n: number) => n.toLocaleString("en-IN");

/** A locked card. Only its owner gets the buttons that change it. */
export function PlayCard({ groupId, card }: { groupId: string; card: PlayerCard }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = card.goals.find((g) => g.id === openId);
  const finished = card.lines.filter((l) => l.done === 5);
  const finishedNow = card.lines.flatMap((l, i) => (l.done === 5 ? [i] : []));
  const [finishedBefore, setFinishedBefore] = useState(finishedNow);
  const [party, setParty] = useState<{ lines: number[]; total: number } | null>(null);

  // Compared while rendering, so lines that were finished before the page opened stay quiet.
  if (finishedNow.join() !== finishedBefore.join()) {
    const lines = finishedNow.filter((line) => !finishedBefore.includes(line));
    setFinishedBefore(finishedNow);
    if (lines.length > 0) {
      setParty({ lines, total: finishedNow.length });
      // The goal's panel would cover the celebration.
      if (card.isMine) setOpenId(null);
    }
  }
  useEffect(() => {
    if (!party) return;
    const timer = setTimeout(() => setParty(null), 4000);
    return () => clearTimeout(timer);
  }, [party]);

  /** How far along the new line a square is, for the wave. */
  const waveStep = (position: number) => {
    const line = party?.lines.find((l) => card.lines[l].squares.includes(position));
    return line === undefined ? null : card.lines[line].squares.indexOf(position);
  };
  const inLine = new Set(finished.flatMap((l) => l.squares));
  const done = card.goals.filter((g) => g.completedAt).length;
  const oneAway = card.lines.filter((l) => l.done === 4).length;

  return (
    <>
      <div className="grid gap-2">
        <p role="status" className="text-lg">
          <strong>{finished.length} {finished.length === 1 ? "line" : "lines"}</strong>, {done} of 25 goals done
          {oneAway > 0 && <span className="text-soft">. {oneAway} {oneAway === 1 ? "line needs" : "lines need"} one more goal.</span>}
        </p>
        <div aria-live="polite">
          {party && (
            <p className="celebration">
              {card.isMine ? celebration(party.lines, party.total) : `${card.playerName} just finished a line!`}
            </p>
          )}
        </div>
      </div>
      {party && <FallingBalls />}
      <div className="grid grid-cols-5 gap-1">
        {card.goals.map((goal) => (
          <button
            key={goal.id} type="button" onClick={() => setOpenId(goal.id)}
            className={`square ${goal.completedAt ? "square-done" : ""} ${inLine.has(goal.position) ? "square-line" : ""} ${waveStep(goal.position) === null ? "" : "square-wave"}`}
            style={{ "--step": waveStep(goal.position) ?? 0 } as CSSProperties}
          >
            <span className="flex w-full items-center justify-between">
              <Ball difficulty={goal.difficulty} />
              {goal.completedAt && (
                <span className="square-tick">
                  <span aria-hidden>{goal.challenge === "open" ? "?" : "✓"}</span>
                  <span className="sr-only">Done{inLine.has(goal.position) && ", in a finished line"}{goal.challenge === "open" && ", challenged"}</span>
                </span>
              )}
            </span>
            <span className="square-text">{goal.text ?? "Private"}</span>
            {goal.target && !goal.completedAt && (
              <span className="square-count"><span className="sr-only">Progress: </span>{number(goal.progress)}/{number(goal.target)}</span>
            )}
          </button>
        ))}
      </div>
      {open && (
        <Sheet title={open.completedAt ? "Goal done" : "Goal"} onClose={() => setOpenId(null)}>
          <div className="flex gap-3">
            <Ball difficulty={open.difficulty} />
            <p className="min-w-0 text-lg [overflow-wrap:anywhere]">{open.text ?? "This goal is private."}</p>
          </div>
          {open.target && <Counter progress={open.progress} target={open.target} />}
          {open.isPrivate && card.isMine && <p className="text-soft">Private. Your friends see only its difficulty and whether it is done.</p>}
          {open.completedAt && <p className="font-semibold text-good">Done on {formatDate(open.completedAt)}</p>}
          {open.note && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{open.note}</p>}
          {open.photo && <ProofPhoto path={open.photo} goal={open.text} />}
          {open.challenge === "open" && (
            <p><Link href={`/g/${open.challengeGroupId ?? groupId}/challenges`} className="font-semibold text-accent">This goal has been challenged</Link>. It counts until the group decides.</p>
          )}
          {card.isMine && !card.isOver && <Changes groupId={groupId} goal={open} />}
          {!card.isMine && !card.isOver && open.completedAt && open.challenge !== "open" && <FriendOptions groupId={groupId} goal={open} />}
        </Sheet>
      )}
    </>
  );
}

function Counter({ progress, target }: { progress: number; target: number }) {
  return (
    <div className="grid gap-1.5">
      <p>{number(progress)} of {number(target)}</p>
      <progress className="counter" value={Math.min(progress, target)} max={target} aria-label="Progress" />
    </div>
  );
}

/** What a friend can do about a finished goal. */
function FriendOptions({ groupId, goal }: { groupId: string; goal: PlayedGoal }) {
  if (goal.challenge === "accepted") return <p className="text-soft">Your group has accepted this goal.</p>;
  return (
    <details>
      <summary className="py-2 font-semibold text-accent">Challenge this goal</summary>
      <ActionForm action={challengeGoal} className="mt-2 grid gap-3">
        <input type="hidden" name="group" value={groupId} />
        <input type="hidden" name="goal" value={goal.id} />
        <label className="grid gap-1.5 font-medium">
          What do you want to ask?
          <textarea className="field font-normal" name="reason" rows={2} required maxLength={MAX_REASON_LENGTH} />
        </label>
        <p className="text-soft">This counts as your vote to reject it. Everyone else in the group votes too.</p>
        <button className="btn justify-self-start">Send challenge</button>
      </ActionForm>
    </details>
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
      <>
      <details>
        <summary className="py-2 font-semibold text-accent">{goal.note || goal.photo ? "Change the note or photo" : "Add a note or photo"}</summary>
        <ActionForm key={`${goal.note}${goal.photo}`} action={updateProof} className="mt-2 grid gap-3">
          {ids}
          <ProofFields isPrivate={goal.isPrivate} note={goal.note} hasPhoto={!!goal.photo} />
          <button className="btn justify-self-start">Save</button>
        </ActionForm>
      </details>
      <details>
        <summary className="py-2 font-semibold text-accent">Not done after all?</summary>
        <ActionForm key="undo" action={undoGoal} className="mt-2 grid gap-3">
          {ids}
          <p>This removes the date, the note and the photo. You can mark the goal as done again later, with a new date.</p>
          <button className="btn btn-quiet justify-self-start">Undo this goal</button>
        </ActionForm>
      </details>
      </>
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
      {goal.target && (
        <ActionForm key="progress" action={setProgress} className="grid gap-3">
          {ids}
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid w-32 gap-1.5 font-medium">
              So far
              <input key={goal.progress} className="field font-normal" name="progress" type="number" inputMode="numeric" min={0} max={MAX_TARGET} defaultValue={goal.progress} />
            </label>
            <button className="btn btn-quiet">Save</button>
            <button className="btn btn-quiet" name="next" value={goal.progress + 1}>Add 1</button>
          </div>
          {goal.progress >= goal.target && (
            <p className="font-semibold text-good">You have reached your target. Mark the goal as done when you are ready.</p>
          )}
        </ActionForm>
      )}
      <ActionForm key="complete" action={completeGoal} className="grid gap-3">
        {ids}
        <ProofFields isPrivate={goal.isPrivate} />
        <button className="btn justify-self-start">Mark as done</button>
      </ActionForm>
      {!goal.target && (
        <details>
          <summary className="py-2 font-semibold text-accent">Count your progress</summary>
          <ActionForm action={addCounter} className="mt-2 grid gap-3">
            {ids}
            <label className="grid gap-1.5 font-medium">
              What number are you counting to?
              <input className="field font-normal" name="target" type="number" inputMode="numeric" required min={1} max={MAX_TARGET} />
            </label>
            <p className="text-soft">Changing this number later needs approval from your group.</p>
            <button className="btn btn-quiet justify-self-start">Add counter</button>
          </ActionForm>
        </details>
      )}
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

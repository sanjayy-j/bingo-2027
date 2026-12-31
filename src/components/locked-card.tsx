"use client";

import Link from "next/link";
import { useState } from "react";
import { requestEdit } from "@/app/actions";
import type { SavedGoal } from "@/lib/data";
import { MAX_GOAL_LENGTH, MAX_TARGET } from "@/lib/game/card";
import { ActionForm } from "./action-form";
import { Ball } from "./ball";
import { Sheet } from "./sheet";

export function LockedCard({ groupId, goals }: { groupId: string; goals: SavedGoal[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = goals.find((g) => g.id === openId);
  return (
    <>
      <div className="grid grid-cols-5 gap-1">
        {goals.map((goal) => (
          <button key={goal.id} type="button" className="square" onClick={() => setOpenId(goal.id)}>
            <Ball difficulty={goal.difficulty} />
            <span className="square-text">{goal.text}</span>
          </button>
        ))}
      </div>
      {open && (
        <Sheet title="Goal" onClose={() => setOpenId(null)}>
          <div className="flex gap-3">
            <Ball difficulty={open.difficulty} />
            <p className="min-w-0 text-lg [overflow-wrap:anywhere]">{open.text}</p>
          </div>
          {open.target && <p className="text-soft">Target: {open.target.toLocaleString("en-IN")}</p>}
          {open.isPrivate && <p className="text-soft">Private. Your friends see only its difficulty.</p>}
          {open.hasPendingEdit ? (
            <Link href={`/g/${groupId}/requests`} className="font-semibold text-accent">An edit is waiting for approval</Link>
          ) : (
            <details>
              <summary className="py-2 font-semibold text-accent">Ask to change this goal</summary>
              <ActionForm action={requestEdit} className="mt-2 grid gap-3">
                <input type="hidden" name="group" value={groupId} />
                <input type="hidden" name="goal" value={open.id} />
                <label className="grid gap-1.5 font-medium">
                  New goal
                  <textarea className="field font-normal" name="text" rows={3} required maxLength={MAX_GOAL_LENGTH} defaultValue={open.text} />
                </label>
                <label className="grid gap-1.5 font-medium">
                  Target number (optional)
                  <input className="field font-normal" name="target" type="number" inputMode="numeric" min={1} max={MAX_TARGET} defaultValue={open.target ?? ""} />
                </label>
                <button className="btn justify-self-start">Send for approval</button>
              </ActionForm>
            </details>
          )}
        </Sheet>
      )}
    </>
  );
}

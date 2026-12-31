"use client";

import { useState } from "react";
import type { DraftGoal } from "@/lib/game/card";
import { parseGoals } from "@/lib/game/parse-goals";
import { Sheet } from "./sheet";

type Props = { room: number; onAdd: (goals: DraftGoal[]) => void; onClose: () => void };

export function PasteSheet({ room, onAdd, onClose }: Props) {
  const [text, setText] = useState("");
  const { goals, problems } = parseGoals(text);
  const tooMany = goals.length > room;
  return (
    <Sheet title="Paste a list" onClose={onClose}>
      <p className="text-soft">Put one goal on each line, with its difficulty in brackets. They fill the empty squares in order.</p>
      <label className="grid gap-1.5 font-medium">
        Your goals
        <textarea className="field font-normal" rows={9} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={"Learn to juggle (1)\nRead 6 novels (2)"} />
      </label>
      {problems.length > 0 && (
        <div role="status" className="text-bad">
          <p>These lines cannot be added:</p>
          <ul className="list-disc pl-5 [overflow-wrap:anywhere]">
            {problems.slice(0, 5).map((p, i) => <li key={i}>“{p.line.slice(0, 40)}”: {p.reason}</li>)}
            {problems.length > 5 && <li>and {problems.length - 5} more</li>}
          </ul>
        </div>
      )}
      {tooMany && <p role="alert" className="text-bad">You pasted {goals.length} goals, but only {room} squares are empty.</p>}
      <button type="button" className="btn justify-self-start" disabled={goals.length === 0 || tooMany} onClick={() => onAdd(goals)}>
        Add {goals.length} {goals.length === 1 ? "goal" : "goals"}
      </button>
    </Sheet>
  );
}

"use client";

import { useState } from "react";
import {
  type Difficulty, type DraftGoal, MAX_GOAL_LENGTH, MAX_PRIVATE_GOALS,
} from "@/lib/game/card";
import { readCounter } from "@/lib/game/counter";
import { CounterFields } from "./counter-fields";
import { GoalBand } from "./goal-band";
import { Sheet } from "./sheet";

type Props = {
  goal: DraftGoal | null;
  difficulty: Difficulty;
  canBePrivate: boolean;
  onSave: (goal: DraftGoal) => void;
  onRemove: () => void;
  onClose: () => void;
};

export function GoalSheet({ goal, difficulty, canBePrivate, onSave, onRemove, onClose }: Props) {
  const [problem, setProblem] = useState("");

  function submit(form: FormData) {
    const text = String(form.get("text")).trim();
    if (!text) return setProblem("Write a goal first.");
    const counter = readCounter(form);
    if ("error" in counter) return setProblem(counter.error);
    onSave({ text, difficulty, ...counter, isPrivate: form.get("private") === "on" });
  }

  return (
    <Sheet title={goal ? "Edit goal" : "Add a goal"} onClose={onClose}>
      <GoalBand difficulty={difficulty} className="-mx-5" detail="Fixed for this square. 5 is the hardest.">Difficulty {difficulty}</GoalBand>
      <form onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }} className="grid gap-4">
        <label className="grid gap-1.5 font-medium">
          Goal
          <textarea className="field font-normal" name="text" rows={3} required autoFocus maxLength={MAX_GOAL_LENGTH} defaultValue={goal?.text} />
        </label>
        <CounterFields optional counter={goal ?? undefined} />
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" name="private" className="size-5" defaultChecked={goal?.isPrivate} disabled={!canBePrivate && !goal?.isPrivate} />
          <span>Keep private <span className="text-soft">(up to {MAX_PRIVATE_GOALS} goals)</span></span>
        </label>
        <p role="alert" className="text-bad empty:hidden">{problem}</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn flex-1">{goal ? "Update goal" : "Add goal"}</button>
          {goal && <button type="button" className="btn btn-quiet" onClick={onRemove}>Remove goal</button>}
        </div>
      </form>
    </Sheet>
  );
}

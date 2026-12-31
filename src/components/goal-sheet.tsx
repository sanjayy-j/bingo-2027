"use client";

import { useState } from "react";
import {
  type Difficulty, type DraftGoal, MAX_GOAL_LENGTH, MAX_PRIVATE_GOALS, MAX_TARGET,
} from "@/lib/game/card";
import { Ball } from "./ball";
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
  const [empty, setEmpty] = useState(false);

  function submit(form: FormData) {
    const text = String(form.get("text")).trim();
    if (!text) return setEmpty(true);
    const target = Number(form.get("target"));
    onSave({ text, difficulty, target: target || null, isPrivate: form.get("private") === "on" });
  }

  return (
    <Sheet title={goal ? "Edit goal" : "Add a goal"} onClose={onClose}>
      <p className="flex items-center gap-3">
        <Ball difficulty={difficulty} />
        <span className="text-soft">This square always holds a goal of difficulty {difficulty}. 5 is hardest.</span>
      </p>
      <form action={submit} className="grid gap-4">
        <label className="grid gap-1.5 font-medium">
          Goal
          <textarea className="field font-normal" name="text" rows={3} required autoFocus maxLength={MAX_GOAL_LENGTH} defaultValue={goal?.text} />
        </label>
        {empty && <p role="alert" className="text-bad">Write a goal first.</p>}
        <label className="grid gap-1.5 font-medium">
          Target number (optional)
          <input className="field font-normal" name="target" type="number" inputMode="numeric" min={1} max={MAX_TARGET} placeholder="15" defaultValue={goal?.target ?? ""} />
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" name="private" className="size-5" defaultChecked={goal?.isPrivate} disabled={!canBePrivate && !goal?.isPrivate} />
          <span>Keep private <span className="text-soft">(up to {MAX_PRIVATE_GOALS} goals)</span></span>
        </label>
        <div className="flex flex-wrap gap-2">
          <button className="btn">{goal ? "Update goal" : "Add goal"}</button>
          {goal && <button type="button" className="btn btn-quiet" onClick={onRemove}>Remove goal</button>}
        </div>
      </form>
    </Sheet>
  );
}

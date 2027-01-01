"use client";

import { useState } from "react";
import {
  type Difficulty, type DraftGoal, MAX_GOAL_LENGTH,
} from "@/lib/game/card";
import type { GroupName } from "@/lib/data";
import { readCounter } from "@/lib/game/counter";
import { CounterFields } from "./counter-fields";
import { GoalBand } from "./goal-band";
import { HideFields } from "./hide-fields";
import { Sheet } from "./sheet";

type Props = {
  goal: DraftGoal | null;
  difficulty: Difficulty;
  groups: GroupName[];
  /** Groups that already have two other goals hidden from them. */
  full: string[];
  onSave: (goal: DraftGoal) => void;
  onRemove: () => void;
  onClose: () => void;
};

export function GoalSheet({ goal, difficulty, groups, full, onSave, onRemove, onClose }: Props) {
  const [problem, setProblem] = useState("");

  function submit(form: FormData) {
    const text = String(form.get("text")).trim();
    if (!text) return setProblem("Write a goal first.");
    const counter = readCounter(form);
    if ("error" in counter) return setProblem(counter.error);
    onSave({ text, difficulty, ...counter, isPrivate: form.get("private") === "on", hiddenFrom: form.getAll("hidden").map(String) });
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
        <HideFields groups={groups} full={full} isPrivate={goal?.isPrivate} hiddenFrom={goal?.hiddenFrom} />
        <p role="alert" className="text-bad empty:hidden">{problem}</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn flex-1">{goal ? "Update goal" : "Add goal"}</button>
          {goal && <button type="button" className="btn btn-quiet" onClick={onRemove}>Remove goal</button>}
        </div>
      </form>
    </Sheet>
  );
}

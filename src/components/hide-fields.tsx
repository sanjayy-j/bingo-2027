"use client";

import { useState } from "react";
import type { GroupName } from "@/lib/data";
import { MAX_PRIVATE_GOALS } from "@/lib/game/card";

type Props = {
  /** Every group that uses the card. */
  groups: GroupName[];
  /** Groups that already have two other goals hidden from them. */
  full: string[];
  isPrivate?: boolean;
  hiddenFrom?: string[];
};

/** Chooses who can read a goal. Single groups are offered only when the card is in several. */
export function HideFields({ groups, full, isPrivate = false, hiddenFrom = [] }: Props) {
  const [everyone, setEveryone] = useState(isPrivate);
  const several = groups.length > 1;
  return (
    <fieldset className="grid">
      <legend className="sr-only">Who can read this goal</legend>
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" name="private" className="size-5 shrink-0" checked={everyone} disabled={!isPrivate && full.length > 0}
          onChange={(e) => setEveryone(e.target.checked)} />
        <span>
          {several ? "Hide from everyone" : "Keep private"}{" "}
          <span className="text-soft">(up to {MAX_PRIVATE_GOALS} goals{several && " for each group"})</span>
        </span>
      </label>
      {several && !everyone && groups.map((group) => (
        <label key={group.id} className="flex min-h-11 items-center gap-3">
          <input type="checkbox" name="hidden" value={group.id} className="size-5 shrink-0"
            defaultChecked={hiddenFrom.includes(group.id)} disabled={full.includes(group.id) && !hiddenFrom.includes(group.id)} />
          <span className="min-w-0 [overflow-wrap:anywhere]">Hide from {group.name}</span>
        </label>
      ))}
    </fieldset>
  );
}

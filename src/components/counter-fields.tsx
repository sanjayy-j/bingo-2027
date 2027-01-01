"use client";

import { useState } from "react";
import { MAX_TARGET } from "@/lib/game/card";
import { type Counter, MAX_PERIODS, MAX_TIMES, NO_COUNTER } from "@/lib/game/counter";

type Props = { counter?: Counter; /** Offers to have no counter at all. */ optional?: boolean };

/** Chooses what a goal counts: one total, or a number of times every week or month. */
export function CounterFields({ counter = NO_COUNTER, optional }: Props) {
  const [kind, setKind] = useState<string>(counter.per ?? (counter.target || !optional ? "total" : ""));
  const per = kind === "week" || kind === "month" ? kind : null;
  return (
    <div className="grid gap-3">
      <label className="grid gap-1.5 font-medium">
        {optional ? "Counter (optional)" : "What do you want to count?"}
        <select className="field font-normal" name="counter" value={kind} onChange={(e) => setKind(e.target.value)}>
          {optional && <option value="">No counter</option>}
          <option value="total">One total, such as 15 books</option>
          <option value="week">A number of times every week</option>
          <option value="month">A number of times every month</option>
        </select>
      </label>
      {per ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid content-start gap-1.5 font-medium">
              Times a {per}
              <input className="field font-normal" name="times" type="number" inputMode="numeric" required min={1} max={MAX_TIMES} defaultValue={counter.times ?? ""} />
            </label>
            <label className="grid content-start gap-1.5 font-medium">
              Number of {per}s
              <input key={per} className="field font-normal" name="target" type="number" inputMode="numeric" required min={1} max={MAX_PERIODS[per]} defaultValue={counter.per === per ? counter.target ?? "" : ""} />
            </label>
          </div>
          <p className="text-soft">
            The count starts again every {per === "week" ? "Monday" : "month"}. The {per}s do not have to be in a row.
          </p>
        </>
      ) : kind && (
        <label className="grid gap-1.5 font-medium">
          What number are you counting to?
          <input className="field font-normal" name="target" type="number" inputMode="numeric" required min={1} max={MAX_TARGET} defaultValue={counter.per ? "" : counter.target ?? ""} />
        </label>
      )}
    </div>
  );
}

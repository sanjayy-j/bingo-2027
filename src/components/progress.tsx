import { logPeriod, setProgress } from "@/app/actions";
import type { PlayedGoal } from "@/lib/data";
import { MAX_TARGET } from "@/lib/game/card";
import { describeCounter } from "@/lib/game/counter";
import { ActionForm } from "./action-form";

const number = (n: number) => n.toLocaleString("en-IN");

function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  return <progress className="counter" value={Math.min(value, max)} max={max} aria-label={label} />;
}

/** How far a goal is. Everyone who can read the goal sees this. */
export function Progress({ goal }: { goal: PlayedGoal }) {
  const { target, times, per, periods, progress } = goal;
  if (!target) return null;
  if (!per || !times)
    return <div className="grid gap-1.5"><p>{number(progress)} of {number(target)}</p><Bar value={progress} max={target} label="Progress" /></div>;
  const now = periods?.[0]?.count ?? 0;
  return (
    <div className="grid gap-3">
      <p className="text-soft">{describeCounter(goal)}</p>
      <div className="grid gap-1.5">
        <p><strong>{number(progress)} of {number(target)}</strong> {target === 1 ? per : `${per}s`} reached</p>
        <Bar value={progress} max={target} label={`${per}s reached`} />
      </div>
      {!goal.completedAt && (
        <div className="grid gap-1.5">
          <p>This {per}: {number(now)} of {number(times)}{now >= times && " ✓"}</p>
          <Bar value={now} max={times} label={`This ${per}`} />
        </div>
      )}
    </div>
  );
}

type CountProps = { label: string; name: string; value: number; addOne?: boolean };

function Count({ label, name, value, addOne }: CountProps) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid w-32 gap-1.5 font-medium">
        {label}
        <input key={value} className="field font-normal" name={name} type="number" inputMode="numeric" min={0} max={MAX_TARGET} defaultValue={value} />
      </label>
      <button className="btn btn-quiet">Save</button>
      {addOne && <button className="btn btn-quiet" name="next" value={value + 1}>Add 1</button>}
    </div>
  );
}

/** The owner's buttons for counting. */
export function ProgressForm({ goal }: { goal: PlayedGoal }) {
  const { per, periods } = goal;
  const id = <input type="hidden" name="goal" value={goal.id} />;
  const reached = goal.target !== null && goal.progress >= goal.target && (
    <p className="font-semibold text-good">You have reached your target. Mark the goal as done when you are ready.</p>
  );
  if (!per || !periods)
    return (
      <ActionForm action={setProgress} className="grid gap-3">
        {id}
        <Count label="So far" name="progress" value={goal.progress} addOne />
        {reached}
      </ActionForm>
    );
  const [now, last] = periods;
  return (
    <>
      <ActionForm key={now.startsOn} action={logPeriod} className="grid gap-3">
        {id}
        <input type="hidden" name="starts" value={now.startsOn} />
        <Count label={`This ${per}`} name="count" value={now.count} addOne />
        {reached}
      </ActionForm>
      {last && (
        <details>
          <summary className="font-semibold">Fix last {per}’s count</summary>
          <ActionForm key={last.startsOn} action={logPeriod} className="mt-2 grid gap-3">
            {id}
            <input type="hidden" name="starts" value={last.startsOn} />
            <Count label={`Last ${per}`} name="count" value={last.count} />
          </ActionForm>
        </details>
      )}
    </>
  );
}

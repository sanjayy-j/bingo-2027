"use client";

import {
  DndContext, type DragEndEvent, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
} from "@dnd-kit/core";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { lockCard, saveCard } from "@/app/actions";
import type { GroupName } from "@/lib/data";
import {
  canSwap, countDifficulties, type Difficulty, DIFFICULTIES, type DraftGoal, fullGroups, LAYOUT, lockProblems,
  placeGoals, REQUIRED, shuffle, type Slots, swap,
} from "@/lib/game/card";
import { list } from "@/lib/text";
import { COLOURS, Pips } from "./ball";
import { GoalSheet } from "./goal-sheet";
import { PasteSheet } from "./paste-sheet";
import { Pattern } from "./pattern";
import { Sheet } from "./sheet";

type SaveState = "saved" | "saving" | { error: string };
type Props = { groupId: string; saved: Slots; leftOver: DraftGoal[]; deadline: string; /** Every group that uses this draft. */ groups: GroupName[]; /** The heading of the page. */ children: ReactNode };

export function CardBuilder({ groupId, saved, leftOver, deadline, groups, children }: Props) {
  const [slots, setSlots] = useState<Slots>(saved);
  const [arranging, setArranging] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [open, setOpen] = useState<number | "paste" | "clear" | "lock" | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [lockError, setLockError] = useState("");
  const [locking, startLocking] = useTransition();
  // Saves run one after another, so an older draft can never replace a newer one.
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
  );

  const unsaved = saveState !== "saved";
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [unsaved]);

  function save(next: Slots) {
    setSaveState("saving");
    const run = queue.current.then(async () => {
      const result = await saveCard(groupId, next).catch(() => ({
        error: "Your draft did not save. Check your connection.",
      }));
      if (queue.current === run) setSaveState(result ?? "saved");
      return !result;
    });
    queue.current = run;
  }

  function update(next: Slots) {
    setSlots(next);
    save(next);
  }

  function tap(index: number) {
    if (!arranging) return setOpen(index);
    // Tapping a square of another difficulty starts again from that square.
    if (picked === null || !canSwap(picked, index)) return setPicked(index);
    if (picked !== index) update(swap(slots, picked, index));
    setPicked(null);
  }

  function drop({ active, over }: DragEndEvent) {
    setPicked(null);
    const from = Number(active.id);
    const to = Number(over?.id ?? from);
    if (from !== to && canSwap(from, to)) update(swap(slots, from, to));
  }

  function addPasted(goals: DraftGoal[]) {
    update(placeGoals(slots, goals).slots);
    setOpen(null);
  }

  function lock() {
    setLockError("");
    startLocking(async () => {
      if (!(await queue.current)) return setLockError("Your draft did not save, so it was not locked. Try saving again.");
      const result = await lockCard(groupId);
      if (result) setLockError(result.error);
    });
  }

  const counts = countDifficulties(slots);
  const problems = lockProblems(slots);
  const filled = slots.filter(Boolean).length;
  const current = typeof open === "number" ? slots[open] : null;

  return (
    <div className="play">
      <div className="grid content-start gap-4">
        {children}
        {leftOver.length > 0 && (
          <div className="bg-ball-3 px-4 py-3 text-tile-ink">
            <p className="font-semibold">Some of your saved goals no longer fit</p>
            <p>Every card now has the same layout. Change the difficulty of these goals and add them again, or choose new ones:</p>
            <ul className="list-disc pl-5 [overflow-wrap:anywhere]">
              {leftOver.map((goal, i) => <li key={i}>{goal.text} ({goal.difficulty})</li>)}
            </ul>
          </div>
        )}
        <ul className="grid grid-cols-5 gap-1 lg:gap-2 [&_.pip]:basis-2" aria-label="Goals added for each difficulty">
          {DIFFICULTIES.map((d) => (
            <li key={d} className="grid min-w-0 gap-1 leading-tight">
              <Pips difficulty={d} />
              <span aria-hidden className={`block h-8 overflow-hidden ${counts[d] === REQUIRED[d] ? COLOURS[d] : "bg-ticket"}`}>
                {counts[d] === REQUIRED[d]
                  ? <Pattern difficulty={d} className="h-full" />
                  : <span className={`block h-full ${COLOURS[d]}`} style={{ width: `${(counts[d] / REQUIRED[d]) * 100}%` }} />}
              </span>
              <span className={counts[d] === REQUIRED[d] ? "font-bold" : "text-soft"}>
                {counts[d]} of {REQUIRED[d]}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="play-board grid content-start gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={`btn btn-small ${arranging ? "" : "btn-quiet"}`} aria-pressed={arranging}
          onClick={() => { setArranging(!arranging); setPicked(null); }}>
          {arranging ? "Done arranging" : "Arrange"}
        </button>
        {arranging ? (
          <button type="button" className="btn btn-small btn-quiet" onClick={() => { setPicked(null); update(shuffle(slots)); }}>Shuffle</button>
        ) : (
          <>
            <button type="button" className="btn btn-small btn-quiet" disabled={filled === 25} onClick={() => setOpen("paste")}>Paste a list</button>
            {filled > 0 && <button type="button" className="btn btn-small btn-quiet" onClick={() => setOpen("clear")}>Clear card</button>}
          </>
        )}
        {typeof saveState === "object" && (
          <button type="button" className="btn btn-small btn-quiet" onClick={() => save(slots)}>Try again</button>
        )}
      </div>

      <div className="grid gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p className="text-soft">
            {arranging
              ? picked === null
                ? "Tap two goals of the same difficulty to swap them, or hold and drag."
                : `Now tap another ${LAYOUT[picked]} to swap with it.`
              : "Tap a square to add or edit a goal."}
          </p>
          <span role="status" className={`${typeof saveState === "object" ? "text-bad" : "text-soft"}`}>
            {saveState === "saving" ? "Saving…" : saveState === "saved" ? (filled > 0 && "Draft saved") : saveState.error}
          </span>
        </div>
        <DndContext id="card" sensors={sensors} onDragEnd={drop}>
          <div className="board">
            {slots.map((goal, i) => (
              <Square key={i} index={i} goal={goal} arranging={arranging} picked={picked === i}
                dimmed={picked !== null && !canSwap(picked, i)} onTap={() => tap(i)} />
            ))}
          </div>
        </DndContext>
      </div>

      </div>

      <section className="grid content-start justify-items-start gap-3">
        <h2>Lock your card</h2>
        {problems.length > 0 ? (
          <ul className="list-disc pl-5 text-soft">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        ) : (
          <p>All 25 goals are ready. You have until {deadline} to lock them.</p>
        )}
        <button type="button" className="btn" disabled={problems.length > 0} onClick={() => setOpen("lock")}>Lock card</button>
      </section>

      {typeof open === "number" && (
        <GoalSheet
          goal={current} difficulty={LAYOUT[open]}
          groups={groups} full={fullGroups(groups.map((g) => g.id), slots.with(open, null))}
          onSave={(goal) => { update(slots.with(open, goal)); setOpen(null); }}
          onRemove={() => { update(slots.with(open, null)); setOpen(null); }}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "paste" && <PasteSheet slots={slots} onAdd={addPasted} onClose={() => setOpen(null)} />}
      {open === "clear" && (
        <Sheet title="Clear this card?" onClose={() => setOpen(null)}>
          <p>This removes all {filled} {filled === 1 ? "goal" : "goals"} from your draft. It cannot be undone.</p>
          <button type="button" className="btn justify-self-start"
            onClick={() => { update(slots.map(() => null)); setOpen(null); }}>Clear card</button>
        </Sheet>
      )}
      {open === "lock" && (
        <Sheet title="Lock this card?" onClose={() => setOpen(null)}>
          <p>Your goals and their squares will be fixed for the year. To change a goal later, every other player must approve it.</p>
          {groups.length > 1 && <p className="[overflow-wrap:anywhere]">This locks it in {list(groups.map((g) => g.name))}, and it stays shared for the rest of the game.</p>}
          <p role="alert" className="text-bad empty:hidden">{lockError}</p>
          <button type="button" className="btn justify-self-start" disabled={locking} onClick={lock}>
            {locking ? "Locking…" : "Lock card"}
          </button>
        </Sheet>
      )}
    </div>
  );
}

type SquareProps = { index: number; goal: DraftGoal | null; arranging: boolean; picked: boolean; dimmed: boolean; onTap: () => void };

function Square({ index, goal, arranging, picked, dimmed, onTap }: SquareProps) {
  const drag = useDraggable({ id: index, disabled: !arranging || !goal });
  const drop = useDroppable({ id: index, disabled: !arranging });
  const difficulty: Difficulty = LAYOUT[index];
  const canDrop = drop.isOver && !drag.isDragging && drop.active !== null && canSwap(Number(drop.active.id), index);
  const { x, y } = drag.transform ?? { x: 0, y: 0 };
  const label = `Row ${Math.floor(index / 5) + 1}, column ${(index % 5) + 1}: ${
    goal ? goal.text : "empty"}, difficulty ${difficulty}`;
  return (
    <button
      ref={(node) => { drag.setNodeRef(node); drop.setNodeRef(node); }}
      {...(arranging ? drag.listeners : {})}
      type="button" onClick={onTap} aria-label={label} aria-pressed={arranging ? picked : undefined}
      style={drag.isDragging ? { transform: `translate(${x}px, ${y}px) scale(1.06)`, zIndex: 10 } : undefined}
      className={`square select-none ${goal ? "" : "border-2 border-dashed border-rule bg-transparent!"} ${
        picked || canDrop ? "outline-3 outline-accent" : ""} ${dimmed ? "opacity-45" : ""} ${drag.isDragging ? "shadow-[var(--shadow-drag)]" : ""}`}
    >
      <Pips difficulty={difficulty} />
      {goal ? <span className="square-text">{goal.text}</span> : <span aria-hidden className="m-auto text-xl text-soft">+</span>}
    </button>
  );
}

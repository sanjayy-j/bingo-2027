"use client";

import {
  DndContext, type DragEndEvent, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
} from "@dnd-kit/core";
import { useEffect, useRef, useState, useTransition } from "react";
import { lockCard, saveCard } from "@/app/actions";
import {
  countDifficulties, type Difficulty, DIFFICULTIES, type DraftGoal, lockProblems, MAX_PRIVATE_GOALS, REQUIRED,
  shuffle, type Slots, swap,
} from "@/lib/game/card";
import { Ball } from "./ball";
import { GoalSheet } from "./goal-sheet";
import { PasteSheet } from "./paste-sheet";
import { Sheet } from "./sheet";

type SaveState = "saved" | "saving" | { error: string };
type Props = { groupId: string; saved: Slots; deadline: string };

export function CardBuilder({ groupId, saved, deadline }: Props) {
  const [slots, setSlots] = useState<Slots>(saved);
  const [arranging, setArranging] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [open, setOpen] = useState<number | "paste" | "lock" | null>(null);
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
    if (picked === null) return setPicked(index);
    if (picked !== index) update(swap(slots, picked, index));
    setPicked(null);
  }

  function drop({ active, over }: DragEndEvent) {
    setPicked(null);
    if (over && over.id !== active.id) update(swap(slots, Number(active.id), Number(over.id)));
  }

  function addPasted(goals: DraftGoal[]) {
    const queueOfGoals = [...goals];
    update(slots.map((slot) => slot ?? queueOfGoals.shift() ?? null));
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
  const suggested = ([5, 4, 3, 2, 1] as Difficulty[]).find((d) => counts[d] < REQUIRED[d]) ?? 1;

  return (
    <>
      <ul className="grid grid-cols-5 gap-1 text-center" aria-label="Goals added for each difficulty">
        {DIFFICULTIES.map((d) => (
          <li key={d} className="grid justify-items-center gap-1">
            <Ball difficulty={d} />
            <span className={`text-sm ${counts[d] === REQUIRED[d] ? "font-bold text-good" : counts[d] > REQUIRED[d] ? "font-bold text-bad" : "text-soft"}`}>
              {counts[d]} of {REQUIRED[d]}
            </span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={`btn ${arranging ? "" : "btn-quiet"}`} aria-pressed={arranging}
          onClick={() => { setArranging(!arranging); setPicked(null); }}>
          {arranging ? "Done arranging" : "Arrange"}
        </button>
        {arranging ? (
          <button type="button" className="btn btn-quiet" onClick={() => { setPicked(null); update(shuffle(slots)); }}>Shuffle</button>
        ) : (
          <button type="button" className="btn btn-quiet" disabled={filled === 25} onClick={() => setOpen("paste")}>Paste a list</button>
        )}
        <span role="status" className={`ml-auto text-sm ${typeof saveState === "object" ? "text-bad" : "text-soft"}`}>
          {saveState === "saving" ? "Saving…" : saveState === "saved" ? (filled > 0 && "Draft saved") : saveState.error}
        </span>
        {typeof saveState === "object" && (
          <button type="button" className="btn btn-quiet" onClick={() => save(slots)}>Try again</button>
        )}
      </div>

      <div className="grid gap-2">
        <p className="text-soft">
          {arranging
            ? picked === null ? "Tap two squares to swap them, or hold and drag." : "Now tap the square to swap it with."
            : "Tap a square to add or edit a goal."}
        </p>
        <DndContext id="card" sensors={sensors} onDragEnd={drop}>
          <div className="grid grid-cols-5 gap-1">
            {slots.map((goal, i) => (
              <Square key={i} index={i} goal={goal} arranging={arranging} picked={picked === i} onTap={() => tap(i)} />
            ))}
          </div>
        </DndContext>
      </div>

      <section className="grid justify-items-start gap-3">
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
          goal={current} suggested={suggested}
          canBePrivate={slots.filter((g) => g?.isPrivate).length < MAX_PRIVATE_GOALS}
          onSave={(goal) => { update(slots.with(open, goal)); setOpen(null); }}
          onRemove={() => { update(slots.with(open, null)); setOpen(null); }}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "paste" && <PasteSheet room={25 - filled} onAdd={addPasted} onClose={() => setOpen(null)} />}
      {open === "lock" && (
        <Sheet title="Lock this card?" onClose={() => setOpen(null)}>
          <p>Your goals and their squares will be fixed for the year. To change a goal later, every other player must approve it.</p>
          <p role="alert" className="text-bad empty:hidden">{lockError}</p>
          <button type="button" className="btn justify-self-start" disabled={locking} onClick={lock}>
            {locking ? "Locking…" : "Lock card"}
          </button>
        </Sheet>
      )}
    </>
  );
}

type SquareProps = { index: number; goal: DraftGoal | null; arranging: boolean; picked: boolean; onTap: () => void };

function Square({ index, goal, arranging, picked, onTap }: SquareProps) {
  const drag = useDraggable({ id: index, disabled: !arranging || !goal });
  const drop = useDroppable({ id: index, disabled: !arranging });
  const { x, y } = drag.transform ?? { x: 0, y: 0 };
  const label = `Row ${Math.floor(index / 5) + 1}, column ${(index % 5) + 1}: ${
    goal ? `${goal.text}, difficulty ${goal.difficulty}` : "empty"}`;
  return (
    <button
      ref={(node) => { drag.setNodeRef(node); drop.setNodeRef(node); }}
      {...(arranging ? drag.listeners : {})}
      type="button" onClick={onTap} aria-label={label} aria-pressed={arranging ? picked : undefined}
      style={drag.isDragging ? { transform: `translate(${x}px, ${y}px) scale(1.06)`, zIndex: 10 } : undefined}
      className={`square select-none ${goal ? "" : "border-dashed bg-transparent!"} ${
        picked || (drop.isOver && !drag.isDragging) ? "outline-3 outline-accent" : ""} ${drag.isDragging ? "shadow-xl" : ""}`}
    >
      {goal ? (
        <>
          <Ball difficulty={goal.difficulty} />
          <span className="square-text">{goal.text}</span>
        </>
      ) : (
        <span aria-hidden className="m-auto text-xl text-soft">+</span>
      )}
    </button>
  );
}

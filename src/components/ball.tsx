import type { Difficulty } from "@/lib/game/card";

export const COLOURS: Record<Difficulty, string> = {
  1: "bg-ball-1", 2: "bg-ball-2", 3: "bg-ball-3", 4: "bg-ball-4", 5: "bg-ball-5",
};

/** The difficulty of a goal, shown as a numbered bingo ball. */
export function Ball({ difficulty }: { difficulty: Difficulty }) {
  return (
    <span className={`ball ${COLOURS[difficulty]}`}>
      <span className="sr-only">Difficulty </span>
      {difficulty}
    </span>
  );
}

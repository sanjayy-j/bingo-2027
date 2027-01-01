export const MAX_GOAL_LENGTH = 120;
export const MAX_NOTE_LENGTH = 300;
export const MAX_REASON_LENGTH = 300;
export const MAX_PRIVATE_GOALS = 2;
export const MAX_TARGET = 1_000_000;

export type Difficulty = 1 | 2 | 3 | 4 | 5;
export const DIFFICULTIES: Difficulty[] = [1, 2, 3, 4, 5];

/**
 * The difficulty of every square, the same for all players. Each row, column
 * and diagonal holds exactly one hard goal (a 4 or the 5), two 3s, one 2 and
 * one 1, so no line can be finished without a hard goal.
 * The database checks the same layout in private.square_difficulty.
 */
export const LAYOUT: readonly Difficulty[] = [
  3, 4, 3, 2, 1,
  3, 2, 1, 3, 4,
  1, 3, 5, 3, 2,
  4, 3, 2, 1, 3,
  2, 1, 3, 4, 3,
];

export type DraftGoal = {
  text: string;
  difficulty: Difficulty;
  target: number | null;
  /** With "per", how many times to do it every week or month. "target" is then the number of weeks or months. */
  times: number | null;
  per: "week" | "month" | null;
  /** Hidden from everyone. */
  isPrivate: boolean;
  /** The groups it is hidden from, when it is not hidden from everyone. */
  hiddenFrom: string[];
};

type Hideable = { isPrivate: boolean; hiddenFrom: readonly string[] };

/** The groups that already have as many goals kept from them as allowed. */
export function fullGroups(groupIds: readonly string[], otherGoals: readonly (Hideable | null)[]): string[] {
  return groupIds.filter((id) => otherGoals.filter((g) => g && (g.isPrivate || g.hiddenFrom.includes(id))).length >= MAX_PRIVATE_GOALS);
}

/** A card is always 25 squares, read left to right and top to bottom. */
export type Slots<T extends DraftGoal = DraftGoal> = (T | null)[];

/** How many goals of each difficulty a finished card has. */
export const REQUIRED = countDifficulties(LAYOUT.map((difficulty) => ({ difficulty })));

export function countDifficulties(slots: readonly ({ difficulty: Difficulty } | null)[]): Record<Difficulty, number> {
  const counts: Record<Difficulty, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const goal of slots) if (goal) counts[goal.difficulty] += 1;
  return counts;
}

/** Explains what still stops a card from being locked. Empty means ready. */
export function lockProblems(slots: Slots): string[] {
  const counts = countDifficulties(slots);
  return DIFFICULTIES.flatMap((d) => {
    const missing = REQUIRED[d] - counts[d];
    return missing > 0 ? [`Add ${missing} more goal${missing === 1 ? "" : "s"} of difficulty ${d}`] : [];
  });
}

/** Puts each goal in the first empty square of its difficulty. */
export function placeGoals<T extends DraftGoal>(slots: Slots<T>, goals: readonly T[]) {
  const next = [...slots];
  const leftOver: T[] = [];
  for (const goal of goals) {
    const index = next.findIndex((slot, i) => !slot && LAYOUT[i] === goal.difficulty);
    if (index === -1) leftOver.push(goal);
    else next[index] = goal;
  }
  return { slots: next, leftOver };
}

/** Rebuilds a saved card, moving any goal that is not on a square of its difficulty. */
export function fitToLayout<T extends DraftGoal & { position: number }>(goals: readonly T[]) {
  const fits = (goal: T) => LAYOUT[goal.position] === goal.difficulty;
  const slots = LAYOUT.map((_, i) => goals.find((g) => g.position === i && fits(g)) ?? null);
  return placeGoals(slots, goals.filter((g) => !fits(g)));
}

export const canSwap = (a: number, b: number) => LAYOUT[a] === LAYOUT[b];

export function swap<T>(items: T[], a: number, b: number): T[] {
  const next = [...items];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

/** Mixes up the goals, but only among squares of the same difficulty. */
export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const next = [...items];
  for (const difficulty of DIFFICULTIES) {
    const squares = LAYOUT.flatMap((d, i) => (d === difficulty ? [i] : []));
    for (let i = squares.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [next[squares[i]], next[squares[j]]] = [next[squares[j]], next[squares[i]]];
    }
  }
  return next;
}

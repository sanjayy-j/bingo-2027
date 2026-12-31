export const GRID_SIZE = 25;
export const MAX_GOAL_LENGTH = 120;
export const MAX_PRIVATE_GOALS = 2;
export const MAX_TARGET = 1_000_000;

export type Difficulty = 1 | 2 | 3 | 4 | 5;
export const DIFFICULTIES: Difficulty[] = [1, 2, 3, 4, 5];

/** How many goals of each difficulty a finished card must have. */
export const REQUIRED: Record<Difficulty, number> = { 1: 4, 2: 8, 3: 8, 4: 4, 5: 1 };

export type DraftGoal = {
  text: string;
  difficulty: Difficulty;
  target: number | null;
  isPrivate: boolean;
};

/** A card is always 25 squares, read left to right and top to bottom. */
export type Slots<T extends DraftGoal = DraftGoal> = (T | null)[];

export function countDifficulties(slots: Slots): Record<Difficulty, number> {
  const counts: Record<Difficulty, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const goal of slots) if (goal) counts[goal.difficulty] += 1;
  return counts;
}

/** Explains what still stops a card from being locked. Empty means ready. */
export function lockProblems(slots: Slots): string[] {
  const counts = countDifficulties(slots);
  return DIFFICULTIES.flatMap((d) => {
    const gap = REQUIRED[d] - counts[d];
    if (gap === 0) return [];
    return gap > 0
      ? [`Add ${gap} more goal${gap === 1 ? "" : "s"} of difficulty ${d}`]
      : [`Remove ${-gap} goal${gap === -1 ? "" : "s"} of difficulty ${d}`];
  });
}

export function swap<T>(items: T[], a: number, b: number): T[] {
  const next = [...items];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

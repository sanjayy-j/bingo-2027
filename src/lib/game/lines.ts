/** What to call a line. The database numbers them: 5 rows, 5 columns, then 2 diagonals. */
export function lineName(line: number): string {
  if (line < 5) return `row ${line + 1}`;
  return line < 10 ? `column ${line - 4}` : "a diagonal";
}

/** The squares of a line, in the same order as the database. */
export function lineSquares(line: number): number[] {
  return [0, 1, 2, 3, 4].map((i) =>
    line < 5 ? line * 5 + i : line < 10 ? i * 5 + line - 5 : line === 10 ? i * 6 : (i + 1) * 4);
}

/** The heading shown when one goal finishes these lines. */
export function celebration(newLines: number[], finishedInTotal: number): string {
  if (finishedInTotal === 12) return "Full card! All 12 lines are done.";
  if (newLines.length > 1) return `${newLines.length} lines at once!`;
  const name = lineName(newLines[0]);
  return `Bingo! You finished ${name}.`;
}

type OpenGoal = { position: number; difficulty: number; completedAt: string | null };

/** The easiest goal that would finish a line by itself, and the line it finishes. */
export function closestGoal<G extends OpenGoal>(goals: G[], lines: { squares: number[]; done: number }[]): { goal: G; line: number } | null {
  let best: { goal: G; line: number } | null = null;
  lines.forEach(({ squares, done }, line) => {
    if (done !== 4) return;
    const goal = goals.find((g) => !g.completedAt && squares.includes(g.position));
    if (goal && (!best || goal.difficulty < best.goal.difficulty)) best = { goal, line };
  });
  return best;
}

import { type Difficulty, type DraftGoal, MAX_GOAL_LENGTH } from "./card";

export type ParsedGoals = {
  goals: DraftGoal[];
  problems: { line: string; reason: string }[];
};

/**
 * Reads a pasted list. The difficulty can follow each goal, as in
 * "Read 4 books (2)", or come from a heading above it, as in "Difficulty 2".
 * One line can also hold a whole row: "Row 1: Read (2) | Run (3)".
 */
export function parseGoals(input: string): ParsedGoals {
  const result: ParsedGoals = { goals: [], problems: [] };
  let heading: Difficulty | null = null;

  const lines = input
    .split(/\r?\n/)
    .flatMap((line) => line.replace(/^\s*row\s+\d+\s*:/i, "").split(/\s\|\s/));

  for (const raw of lines) {
    const line = raw.replace(/\*\*/g, "").trim();
    if (!line) continue;

    const headingMatch = line.match(/^[#\s]*difficulty\s*:?\s*([1-5])\s*:?$/i);
    if (headingMatch) {
      heading = Number(headingMatch[1]) as Difficulty;
      continue;
    }

    const trailing = line.match(/[([]\s*([1-5])\s*[)\]]\s*$/);
    const difficulty = trailing ? (Number(trailing[1]) as Difficulty) : heading;
    const text = (trailing ? line.slice(0, trailing.index) : line)
      .replace(/^[-*•]\s+/, "")
      .replace(/^\[[ x]\]\s*/i, "")
      .replace(/^\d{1,2}[.)]\s+/, "")
      .trim();

    if (!text) result.problems.push({ line, reason: "it has no goal text" });
    else if (!difficulty) result.problems.push({ line, reason: "it has no difficulty" });
    else if (text.length > MAX_GOAL_LENGTH)
      result.problems.push({ line, reason: `it is longer than ${MAX_GOAL_LENGTH} characters` });
    else result.goals.push({ text, difficulty, target: null, times: null, per: null, isPrivate: false, hiddenFrom: [] });
  }
  return result;
}

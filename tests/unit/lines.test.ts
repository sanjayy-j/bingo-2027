import { describe, expect, it } from "vitest";
import { celebration, closestGoal, lineName, lineSquares } from "@/lib/game/lines";

describe("line names", () => {
  it("follow the database's order", () => {
    expect([0, 4, 5, 9, 10, 11].map(lineName)).toEqual(["row 1", "row 5", "column 1", "column 5", "a diagonal", "a diagonal"]);
  });

  it("make the heading for one line, several lines and a full card", () => {
    expect(celebration([2], 1)).toBe("Bingo! You finished row 3.");
    expect(celebration([2, 7, 10], 5)).toBe("3 lines at once!");
    expect(celebration([11], 12)).toBe("Full card! All 12 lines are done.");
  });
});

it("line squares follow the database's order", () => {
  expect([0, 4, 5, 9, 10, 11].map(lineSquares)).toEqual([
    [0, 1, 2, 3, 4], [20, 21, 22, 23, 24], [0, 5, 10, 15, 20], [4, 9, 14, 19, 24], [0, 6, 12, 18, 24], [4, 8, 12, 16, 20],
  ]);
});

describe("the goal that would finish a line", () => {
  const goals = (done: number[], difficulty: number[] = []) => Array.from({ length: 25 }, (_, position) => ({
    position, difficulty: difficulty[position] ?? 3, completedAt: done.includes(position) ? "2027-02-01" : null,
  }));
  const row = [0, 1, 2, 3, 4], column = [0, 5, 10, 15, 20];

  it("is missing until a line has four finished goals", () => {
    expect(closestGoal(goals([0, 1, 2]), [{ squares: row, done: 3 }])).toBeNull();
    expect(closestGoal(goals(row), [{ squares: row, done: 5 }])).toBeNull();
  });
  it("is the easiest one when two lines are close", () => {
    const close = [{ squares: row, done: 4 }, { squares: column, done: 4 }];
    const difficulty = Array(25).fill(3); difficulty[4] = 2; difficulty[20] = 1;
    expect(closestGoal(goals([0, 1, 2, 3, 5, 10, 15], difficulty), close)).toMatchObject({ line: 1, goal: { position: 20 } });
  });
});

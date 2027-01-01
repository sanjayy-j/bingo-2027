import { describe, expect, it } from "vitest";
import {
  canSwap, countDifficulties, type Difficulty, type DraftGoal, fitToLayout, fullGroups, LAYOUT, lockProblems, placeGoals,
  shuffle, type Slots, swap,
} from "@/lib/game/card";
import { parseGoals } from "@/lib/game/parse-goals";
import { sampleGoals, sampleList } from "../support/sample-goals.mjs";

const full = sampleGoals as unknown as (DraftGoal & { position: number })[];
const empty: Slots = LAYOUT.map(() => null);
const goal = (text: string, difficulty: Difficulty): DraftGoal => ({ text, difficulty, target: null, times: null, per: null, isPrivate: false, hiddenFrom: [] });

describe("the fixed layout", () => {
  const five = [0, 1, 2, 3, 4];
  const lines = [
    ...five.map((r) => five.map((c) => r * 5 + c)),
    ...five.map((c) => five.map((r) => r * 5 + c)),
    five.map((i) => i * 6),
    five.map((i) => i * 4 + 4),
  ];

  it("has 5, 5, 10, 4 and 1 goals of difficulty 1 to 5, with the 5 in the centre", () => {
    expect(countDifficulties(full)).toEqual({ 1: 5, 2: 5, 3: 10, 4: 4, 5: 1 });
    expect(LAYOUT[12]).toBe(5);
  });

  it("gives all 12 lines one hard goal, two 3s, one 2 and one 1", () => {
    expect(lines).toHaveLength(12);
    for (const line of lines) {
      const sorted = line.map((i) => LAYOUT[i]).sort();
      expect(sorted.slice(0, 4)).toEqual([1, 2, 3, 3]);
      expect(sorted[4]).toBe(line.includes(12) ? 5 : 4);
    }
  });
});

describe("filling a card", () => {
  it("is ready once every square has a goal", () => {
    expect(lockProblems(full)).toEqual([]);
    expect(lockProblems(full.map((g) => (g.difficulty === 5 ? null : g)))).toEqual(["Add 1 more goal of difficulty 5"]);
  });

  it("puts pasted goals on empty squares of their difficulty", () => {
    const { slots, leftOver } = placeGoals(empty, [goal("Hard", 5), goal("Easy", 1), goal("Too hard", 5)]);
    expect(slots[12]?.text).toBe("Hard");
    expect(slots[4]?.text).toBe("Easy");
    expect(leftOver.map((g) => g.text)).toEqual(["Too hard"]);
  });

  it("keeps a full list in the order it was written", () => {
    expect(placeGoals(empty, full).slots).toEqual(full);
  });

  it("moves goals from an older draft and reports what no longer fits", () => {
    const old = [
      { ...goal("Stays", 5), position: 12 }, { ...goal("Moves", 1), position: 0 },
      { ...goal("Extra", 5), position: 1 },
    ];
    const { slots, leftOver } = fitToLayout(old);
    expect(slots[12]?.text).toBe("Stays");
    expect(slots[4]?.text).toBe("Moves");
    expect(leftOver.map((g) => g.text)).toEqual(["Extra"]);
  });
});

describe("arranging", () => {
  it("swaps two squares, including an empty one", () => {
    expect(swap(["a", null, "c"], 0, 1)).toEqual([null, "a", "c"]);
  });

  it("allows swaps only between squares of the same difficulty", () => {
    expect(canSwap(1, 9)).toBe(true);
    expect(canSwap(1, 0)).toBe(false);
  });

  it("shuffles every goal without breaking the layout", () => {
    const after = shuffle(full, () => 0);
    expect(after).not.toEqual(full);
    expect(after.map((g) => g.difficulty)).toEqual(LAYOUT);
    expect(new Set(after)).toEqual(new Set(full));
  });
});

describe("pasted lists", () => {
  it("reads a full list in order", () => {
    const { goals, problems } = parseGoals(sampleList);
    expect(problems).toEqual([]);
    expect(goals.map((g) => g.text)).toEqual(sampleGoals.map((g) => g.text));
  });

  it("reads headings, numbering, checkboxes and bullets", () => {
    const { goals } = parseGoals("**Difficulty 3**\n\n1. Run 5 km\n- [ ] Learn chess\n* Draw (1)");
    expect(goals.map((g) => [g.text, g.difficulty])).toEqual([
      ["Run 5 km", 3], ["Learn chess", 3], ["Draw", 1],
    ]);
  });

  it("reads rows and keeps numbers that belong to a goal", () => {
    const { goals } = parseGoals("Row 1: 10 pull-ups in one go (2) | Watch a sunrise (1)");
    expect(goals.map((g) => g.text)).toEqual(["10 pull-ups in one go", "Watch a sunrise"]);
  });

  it("reports lines it cannot use", () => {
    const { goals, problems } = parseGoals(`Read more\n${"x".repeat(121)} (2)`);
    expect(goals).toEqual([]);
    expect(problems.map((p) => p.reason)).toEqual([
      "it has no difficulty", "it is longer than 120 characters",
    ]);
  });
});

it("counts goals hidden from everyone and from one group against the same limit", () => {
  const hidden = (isPrivate: boolean, ...hiddenFrom: string[]) => ({ isPrivate, hiddenFrom });
  expect(fullGroups(["a", "b"], [null, hidden(false, "a")])).toEqual([]);
  expect(fullGroups(["a", "b"], [hidden(true), hidden(false, "a")])).toEqual(["a"]);
  expect(fullGroups(["a", "b"], [hidden(true), hidden(true)])).toEqual(["a", "b"]);
});

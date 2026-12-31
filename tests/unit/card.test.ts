import { describe, expect, it } from "vitest";
import { countDifficulties, lockProblems, shuffle, type Slots, swap } from "@/lib/game/card";
import { parseGoals } from "@/lib/game/parse-goals";
import { sampleGoals, sampleList } from "../support/sample-goals.mjs";

const full = sampleGoals as unknown as Slots;

describe("difficulty counts", () => {
  it("accepts 4, 8, 8, 4 and 1", () => {
    expect(countDifficulties(full)).toEqual({ 1: 4, 2: 8, 3: 8, 4: 4, 5: 1 });
    expect(lockProblems(full)).toEqual([]);
  });

  it("explains missing and extra goals", () => {
    const wrong = full.map((g) => (g?.difficulty === 5 ? { ...g, difficulty: 4 as const } : g));
    expect(lockProblems(wrong)).toEqual([
      "Remove 1 goal of difficulty 4",
      "Add 1 more goal of difficulty 5",
    ]);
  });
});

describe("arranging", () => {
  it("swaps two squares, including an empty one", () => {
    expect(swap(["a", null, "c"], 0, 1)).toEqual([null, "a", "c"]);
  });

  it("keeps every goal when shuffling", () => {
    const before = [1, 2, 3, 4, 5];
    const after = shuffle(before, () => 0);
    expect(after).not.toEqual(before);
    expect([...after].sort()).toEqual(before);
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

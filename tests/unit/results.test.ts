import { describe, expect, it } from "vitest";
import { verdict } from "@/lib/game/results";

const player = (displayName: string, place: number | null, lines = 0, difficulty = 0, goalsDone = difficulty) =>
  ({ displayName, place, lines, difficulty, goalsDone });

describe("the final verdict", () => {
  it("names a winner on lines", () => {
    expect(verdict([player("Asha", 1, 3, 40), player("Ben", 2, 2, 50)])).toEqual({
      title: "Asha wins!", reason: "With 3 lines and 40 points.",
    });
  });

  it("explains both tie-breakers", () => {
    expect(verdict([player("Asha", 1, 1, 20), player("Ben", 2, 1, 15)]).reason)
      .toBe("Ben also had 1 line, so points decided it: 20 to 15.");
    expect(verdict([player("Asha", 1, 1, 20), player("Ben", 2, 1, 20)]).reason)
      .toBe("Ben also had 1 line and 20 points, but Asha got there first.");
  });

  it("lets players share first place", () => {
    expect(verdict([player("Asha", 1, 1, 13), player("Ben", 1, 1, 13), player("Chen", 1, 1, 13)])).toEqual({
      title: "Asha, Ben and Chen share first place", reason: "They all ended with 1 line and 13 points.",
    });
  });

  it("copes with no finished goals and no locked cards", () => {
    expect(verdict([player("Asha", 1), player("Ben", 1)]).reason).toBe("No one finished a goal.");
    expect(verdict([player("Asha", null)]).reason).toBe("No one locked a card.");
  });
});

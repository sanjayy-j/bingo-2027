import { describe, expect, it } from "vitest";
import { celebration, lineName } from "@/lib/game/lines";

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

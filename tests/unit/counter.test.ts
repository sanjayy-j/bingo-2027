import { describe, expect, it } from "vitest";
import { describeCounter, readCounter } from "@/lib/game/counter";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return readCounter(data);
};

describe("counters", () => {
  it("are described in words", () => {
    expect(describeCounter({ target: 13, times: 4, per: "week" })).toBe("4 times a week for 13 weeks");
    expect(describeCounter({ target: 1, times: 1, per: "month" })).toBe("1 time a month for 1 month");
    expect(describeCounter({ target: 100000, times: null, per: null })).toBe("target 1,00,000");
    expect(describeCounter({ target: null, times: null, per: null })).toBeNull();
  });
  it("are read from a form", () => {
    expect(form({})).toEqual({ target: null, times: null, per: null });
    expect(form({ counter: "", target: "9" })).toEqual({ target: null, times: null, per: null });
    expect(form({ counter: "total", target: "15", times: "4" })).toEqual({ target: 15, times: null, per: null });
    expect(form({ counter: "month", target: "6", times: "12" })).toEqual({ target: 6, times: 12, per: "month" });
  });
  it("explain what is wrong", () => {
    expect(form({ counter: "total", target: "1.5" })).toEqual({ error: "Use a whole number to count to." });
    expect(form({ counter: "week", target: "13", times: "0" })).toMatchObject({ error: expect.stringContaining("times a week") });
    expect(form({ counter: "month", target: "13", times: "2" })).toEqual({ error: "Use 1 to 12 months." });
  });
});

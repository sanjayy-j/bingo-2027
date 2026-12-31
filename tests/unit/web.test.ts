import { describe, expect, it } from "vitest";
import { endOfDayInIndia, formatDate, toDateInput } from "@/lib/dates";
import { safePath } from "@/lib/safe-path";

describe("dates", () => {
  it("end a day at 23:59:59 in India", () => {
    const end = endOfDayInIndia("2027-01-07")!;
    expect(end).toBe("2027-01-07T18:29:59.000Z");
    expect(toDateInput(end)).toBe("2027-01-07");
    expect(formatDate(end)).toBe("7 January 2027");
    expect(endOfDayInIndia("soon")).toBeNull();
  });
});

describe("return paths after signing in", () => {
  it("allow this site only", () => {
    expect(safePath("/join/abc123")).toBe("/join/abc123");
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/a\r\nb", "", null])
      expect(safePath(bad)).toBe("/groups");
  });
});

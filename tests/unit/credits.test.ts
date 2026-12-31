import { describe, expect, it } from "vitest";
import { badLines, isTool } from "../../scripts/check-credits.mjs";

describe("contributor check", () => {
  it("rejects credits for AI tools", () => {
    expect(badLines("feat: x\n\nCo-Authored-By: Claude <noreply@anthropic.com>")).toHaveLength(1);
    expect(badLines("feat: x\n\n🤖 Generated with [Some Tool](https://example.com)")).toHaveLength(1);
    expect(isTool("dependabot[bot] <support@github.com>")).toBe(true);
  });

  it("allows people and ordinary messages", () => {
    expect(badLines("feat: move cursor\n\nCo-authored-by: Asha <asha@example.com>")).toEqual([]);
    expect(isTool("Asha <asha@example.com>")).toBe(false);
    expect(isTool("GitHub <noreply@github.com>")).toBe(false);
  });
});

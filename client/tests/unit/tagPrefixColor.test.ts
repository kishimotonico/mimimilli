import { describe, expect, it } from "vitest";
import { tagPrefixColorToCss } from "../../src/entities/work/tagPrefixColor";

describe("tagPrefixColorToCss", () => {
  it("falls back to cat when color is null or undefined", () => {
    expect(tagPrefixColorToCss(null)).toBe("var(--cat-color)");
    expect(tagPrefixColorToCss(undefined)).toBe("var(--cat-color)");
  });
});

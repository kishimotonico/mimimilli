import { describe, expect, it } from "vitest";
import { truncateTag } from "../../src/shared/ui/truncateTag";

describe("truncateTag", () => {
  it("収まるタグはそのまま", () => {
    expect(truncateTag("cv/霧島レイ", 20)).toBe("cv/霧島レイ");
    expect(truncateTag("cv/*", 4)).toBe("cv/*");
  });

  it("深いパスは、prefix と最初の段を残して真ん中を省き、最後の段を残す", () => {
    const result = truncateTag("aa/bb/cc/dd/ee/ff/最後の段", 16);

    expect(result).toBe("aa/bb/…/最後の段");
    expect(result.startsWith("aa/")).toBe(true);
    expect(result.endsWith("/最後の段")).toBe(true);
  });

  it("2段の値は、prefix と最後の段を残して間を省く", () => {
    expect(truncateTag("aa/bbbbbbbbbbbb/最後の段", 12)).toBe("aa/…/最後の段");
  });

  it("後ろの段も長ければ、その末尾を省く。prefix は残す", () => {
    const result = truncateTag("aa/bb/cc/dd/とても長い最後の段の名前", 14);

    expect(result.startsWith("aa/bb/…/")).toBe(true);
    expect([...result].length).toBeLessThanOrEqual(14);
    expect(result.endsWith("…")).toBe(true);
  });

  it("スラッシュの無いタグは末尾を省く", () => {
    expect(truncateTag("とても長いタグの名前です", 6)).toBe("とても長い…");
  });

  it("値が1段のタグは、prefix を残して値の末尾を省く", () => {
    expect(truncateTag("cv/とても長い声優の名前です", 8)).toBe("cv/とても長…");
  });
});

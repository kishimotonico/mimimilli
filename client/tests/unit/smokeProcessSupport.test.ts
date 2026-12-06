import { describe, expect, it } from "vitest";
import { withDeadline } from "../smoke/processSupport";

describe("withDeadline", () => {
  it("期限内に終われば結果を返す", async () => {
    await expect(withDeadline(async () => 1, 100, "処理")).resolves.toBe(1);
  });

  it("解決しない処理は期限で label 付きで reject する", async () => {
    await expect(withDeadline(() => new Promise<void>(() => {}), 30, "newPage")).rejects.toThrow(
      "newPage が 30ms の期限内に終わりませんでした",
    );
  });
});

import { describe, expect, it } from "vitest";
import { ApiRequestError } from "../../src/shared/api/http";
import { isCandidatesStale } from "../../src/features/scan/model/candidatesStale";

describe("isCandidatesStale", () => {
  it("409 の失敗は候補が更新されたものとして扱う", () => {
    expect(isCandidatesStale(new ApiRequestError(409, "conflict", "候補が更新されています"))).toBe(
      true,
    );
  });

  it("別の操作が使用中（busy）の一時的な競合は、候補の更新として扱わない", () => {
    expect(isCandidatesStale(new ApiRequestError(409, "busy", "使用中です"))).toBe(false);
  });

  it("409 以外の失敗や、API エラーでない例外は扱わない", () => {
    expect(isCandidatesStale(new ApiRequestError(500, "internal", "失敗"))).toBe(false);
    expect(isCandidatesStale(new Error("通信エラー"))).toBe(false);
  });
});

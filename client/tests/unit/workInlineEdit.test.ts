import { describe, expect, it } from "vitest";
import {
  applyUrlOperation,
  readUrlDraft,
  URL_REQUIRED_MESSAGE,
  revertUrlOperation,
  tagOperationMessage,
} from "../../src/features/library/model/workInlineEdit";

const a = { label: "A", url: "https://a.example" };
const b = { label: "B", url: "https://b.example" };
const c = { label: "C", url: "https://c.example" };

describe("readUrlDraft", () => {
  it("両方空なら取り消し、名前だけならURLを求め、http(s) 以外はエラー、名前が空なら「リンク」", () => {
    expect(readUrlDraft({ label: " ", url: "  " })).toEqual({ kind: "cancel" });
    expect(readUrlDraft({ label: "x", url: "  " })).toEqual({
      kind: "invalid",
      message: URL_REQUIRED_MESSAGE,
    });
    expect(readUrlDraft({ label: "x", url: "javascript:alert(1)" }).kind).toBe("invalid");
    expect(readUrlDraft({ label: " ", url: " https://a.example " })).toEqual({
      kind: "entry",
      entry: { label: "リンク", url: "https://a.example" },
    });
  });
});

describe("revertUrlOperation", () => {
  it("後から並びが変わっていても、操作した項目を探して取り消す", () => {
    expect(revertUrlOperation([c, a, b], { kind: "add", entry: b })).toEqual([c, a]);
    expect(
      revertUrlOperation([c, a, b], { kind: "change", index: 0, before: c, after: a }),
    ).toEqual([c, c, b]);
    expect(revertUrlOperation([a], { kind: "remove", index: 1, entry: b })).toEqual([a, b]);
  });

  it("取り消す相手がもう無い、削除したものがもう戻っていれば null", () => {
    expect(revertUrlOperation([a], { kind: "add", entry: b })).toBeNull();
    expect(revertUrlOperation([a, b], { kind: "remove", index: 1, entry: b })).toBeNull();
  });
});

describe("applyUrlOperation", () => {
  it("変更・削除する位置の項目が始めたときと違えば null", () => {
    expect(applyUrlOperation([a, b], { kind: "remove", index: 1, entry: b })).toEqual([a]);
    expect(applyUrlOperation([c, b], { kind: "remove", index: 0, entry: a })).toBeNull();
    expect(applyUrlOperation([c], { kind: "change", index: 0, before: a, after: b })).toBeNull();
  });
});

it("タグのトーストは prefix を除いた値で出す", () => {
  expect(tagOperationMessage("cv/天音かなで", "remove")).toBe("タグ「天音かなで」を外しました");
});

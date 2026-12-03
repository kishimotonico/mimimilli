import { describe, expect, it } from "vitest";
import {
  readUrlDraft,
  revertUrlOperation,
  tagOperationMessage,
} from "../../src/features/library/model/workInlineEdit";

const a = { label: "A", url: "https://a.example" };
const b = { label: "B", url: "https://b.example" };
const c = { label: "C", url: "https://c.example" };

describe("readUrlDraft", () => {
  it("URL が空なら取り消し、http(s) 以外はエラー、名前が空なら「リンク」", () => {
    expect(readUrlDraft({ label: "x", url: "  " })).toEqual({ kind: "cancel" });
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

  it("取り消す相手がもう無ければ null", () => {
    expect(revertUrlOperation([a], { kind: "add", entry: b })).toBeNull();
  });
});

it("タグのトーストは prefix を除いた値で出す", () => {
  expect(tagOperationMessage("cv/天音かなで", "remove")).toBe("タグ「天音かなで」を外しました");
});

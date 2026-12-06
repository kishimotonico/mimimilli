import { describe, expect, it } from "vitest";
import { nts } from "../helpers/tag";
import {
  applyUrlOperation,
  readUrlDraft,
  reinsertTag,
  URL_REQUIRED_MESSAGE,
  revertUrlOperation,
  tagOperationMessage,
} from "../../src/features/work-page/model/workInlineEdit";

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
    expect(revertUrlOperation([c, a, b], { kind: "add", entry: b }, [a, b])).toEqual([c, a]);
    expect(
      revertUrlOperation([c, a, b], { kind: "change", index: 0, before: c, after: a }, [a, b]),
    ).toEqual([c, c, b]);
    expect(revertUrlOperation([a], { kind: "remove", index: 1, entry: b }, [a])).toEqual([a, b]);
  });

  it("同じ名前とURLの重複の片方を消したときは、元の位置へ戻す", () => {
    const remove = { kind: "remove", index: 0, entry: a } as const;
    expect(revertUrlOperation([b, a], remove, [b, a])).toEqual([a, b, a]);
  });

  it("同じ名前とURLの項目の数が操作の直後と違えば、追加・変更でも対象を特定できず null", () => {
    // a がもう1件ある状態で a を追加 → 他で追加分が消えた
    expect(revertUrlOperation([a], { kind: "add", entry: a }, [a, a])).toBeNull();
    // 変更後の値と同じ項目が、他で足された
    expect(
      revertUrlOperation([a, a, b], { kind: "change", index: 0, before: c, after: a }, [a, b]),
    ).toBeNull();
  });

  it("取り消す相手がもう無い、削除したものが他で足されていれば null", () => {
    expect(revertUrlOperation([a], { kind: "add", entry: b }, [a, b])).toBeNull();
    expect(revertUrlOperation([a, b], { kind: "remove", index: 1, entry: b }, [a])).toBeNull();
    expect(
      revertUrlOperation([a, b, a], { kind: "remove", index: 0, entry: a }, [b, a]),
    ).toBeNull();
  });
});

describe("applyUrlOperation", () => {
  it("変更・削除する位置の項目が始めたときと違えば null", () => {
    expect(applyUrlOperation([a, b], { kind: "remove", index: 1, entry: b })).toEqual([a]);
    expect(applyUrlOperation([c, b], { kind: "remove", index: 0, entry: a })).toBeNull();
    expect(applyUrlOperation([c], { kind: "change", index: 0, before: a, after: b })).toBeNull();
  });
});

describe("reinsertTag", () => {
  const [x, y, z, w] = nts(["x", "y", "z", "w"]);

  it("ほかの並びが同じなら元の位置へ、先頭・末尾・途中のどこでも戻す", () => {
    expect(reinsertTag([y!, z!], x!, [x!, y!, z!])).toEqual([x, y, z]);
    expect(reinsertTag([x!, z!], y!, [x!, y!, z!])).toEqual([x, y, z]);
    expect(reinsertTag([x!, y!], z!, [x!, y!, z!])).toEqual([x, y, z]);
  });

  it("ほかのタグが増減していたら、前のタグの直後、無ければ後ろのタグの直前、手がかりが無ければ末尾", () => {
    expect(reinsertTag([x!, w!, z!], y!, [x!, y!, z!])).toEqual([x, y, w, z]);
    expect(reinsertTag([w!, z!], y!, [x!, y!, z!])).toEqual([w, y, z]);
    expect(reinsertTag([w!], y!, [x!, y!, z!])).toEqual([w, y]);
  });
});

it("タグのトーストは prefix を除いた値で出す", () => {
  expect(tagOperationMessage("cv/天音かなで", "remove")).toBe("タグ「天音かなで」を外しました");
});

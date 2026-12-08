import { EMPTY_QUERY, type Condition, type LibraryQuery } from "@mimimilli/shared";
import { describe, expect, it } from "vitest";
import { folderShape, isErrorOnly, isFavoriteOnly } from "../../src/entities/library/folderShape";
import { nt } from "../helpers/tag";

const orOf: Condition = {
  type: "or",
  children: [{ type: "hasError" }, { type: "bookmarked" }],
};
const q = (patch: Partial<LibraryQuery>): LibraryQuery => ({ ...EMPTY_QUERY, ...patch });

describe("folderShape", () => {
  it.each([
    ["空", q({}), { kind: "all" }],
    ["お気に入り", q({ bookmarked: true }), { kind: "single", field: "bookmarked" }],
    ["エラーあり", q({ error: true }), { kind: "single", field: "error" }],
    ["最終再生", q({ lastPlayed: { kind: "missing" } }), { kind: "single", field: "lastPlayed" }],
    [
      "追加日",
      q({ added: { kind: "year", year: "2025" } as never }),
      { kind: "single", field: "added" },
    ],
    [
      "タグ1つ",
      q({ tags: { all: [{ kind: "tag", tag: nt("ASMR") }], none: [] } }),
      { kind: "tag", tag: nt("ASMR") },
    ],
    ["お気に入りでない", q({ bookmarked: false }), { kind: "funnel" }],
    [
      "タグ除外",
      q({ tags: { all: [], none: [{ kind: "tag", tag: nt("ASMR") }] } }),
      { kind: "funnel" },
    ],
    [
      "複数の欄",
      q({ bookmarked: true, tags: { all: [{ kind: "tag", tag: nt("a") }], none: [] } }),
      { kind: "funnel" },
    ],
    ["extra だけ", q({ extra: orOf }), { kind: "funnel" }],
    ["お気に入り＋extra", q({ bookmarked: true, extra: orOf }), { kind: "funnel" }],
    ["エラー＋extra", q({ error: true, extra: orOf }), { kind: "funnel" }],
    [
      "タグ1つ＋extra（ドロップ先なし）",
      q({ tags: { all: [{ kind: "tag", tag: nt("ASMR") }], none: [] }, extra: orOf }),
      { kind: "funnel" },
    ],
    ["キーワード", q({ keyword: [{ text: "雨", exclude: false }] }), { kind: "funnel" }],
  ])("%s", (_label, query, expected) => {
    expect(folderShape(query)).toEqual(expected);
  });

  it("エラー・お気に入りの案内は、その欄だけの形のときに出す", () => {
    expect(isErrorOnly(folderShape(q({ error: true })))).toBe(true);
    expect(isErrorOnly(folderShape(q({ bookmarked: true })))).toBe(false);
    expect(isFavoriteOnly(folderShape(q({ bookmarked: true })))).toBe(true);
    expect(isFavoriteOnly(folderShape(q({ bookmarked: true, error: true })))).toBe(false);
    expect(isErrorOnly(folderShape(q({ error: true, extra: orOf })))).toBe(false);
    expect(isFavoriteOnly(folderShape(q({ bookmarked: true, extra: orOf })))).toBe(false);
  });
});

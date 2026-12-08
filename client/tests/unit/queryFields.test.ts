import { describe, expect, it } from "vitest";
import type { Condition, IsoDate, NormalizedTag, TagPath } from "@mimimilli/shared";
import { conditionSentence } from "../../src/entities/library/conditionSentence";
import { QUERY_FIELD_UI } from "../../src/entities/library/queryFields";

const d = (s: string) => s as IsoDate;
const tag = (s: string) => ({ kind: "tag" as const, tag: s as NormalizedTag });
const under = (s: string) => ({ kind: "under" as const, path: s as TagPath });

describe("QUERY_FIELD_UI.chipText", () => {
  it("タグ", () => {
    const t = QUERY_FIELD_UI.tags.chipText;
    expect(t({ term: tag("癒し"), negated: false })).toBe("癒し");
    expect(t({ term: tag("cv/霧島レイ"), negated: false })).toBe("cv/霧島レイ");
    expect(t({ term: under("cv"), negated: false })).toBe("cv/*");
    expect(t({ term: tag("ASMR"), negated: true })).toBe("タグ: ASMR");
    expect(t({ term: under("cv"), negated: true })).toBe("タグ: cv/*");
  });

  it("キーワード", () => {
    expect(
      QUERY_FIELD_UI.keyword.chipText([
        { text: "耳かき", exclude: false },
        { text: "雨", exclude: true },
      ]),
    ).toBe("耳かき -雨");
  });

  it("追加日", () => {
    const t = QUERY_FIELD_UI.added.chipText;
    expect(t({ kind: "within", days: 7 })).toBe("追加日: 7日以内");
    expect(t({ kind: "before", days: 30 })).toBe("追加日: 30日より前");
    expect(t({ kind: "within", days: 365 })).toBe("追加日: 1年以内");
    expect(t({ kind: "before", days: 730 })).toBe("追加日: 2年より前");
    expect(t({ kind: "year", year: "2024" })).toBe("追加日: 2024年");
    expect(t({ kind: "range", from: d("2026-12-01"), to: d("2026-12-07") })).toBe(
      "追加日: 2026/12/01〜2026/12/07",
    );
    expect(t({ kind: "range", from: d("2026-12-01"), to: null })).toBe("追加日: 2026/12/01〜");
    expect(t({ kind: "range", from: null, to: d("2026-12-07") })).toBe("追加日: 〜2026/12/07");
  });

  it("最終再生", () => {
    const t = QUERY_FIELD_UI.lastPlayed.chipText;
    expect(t({ kind: "within", days: 7 })).toBe("最終再生: 7日以内");
    expect(t({ kind: "before", days: 365 })).toBe("最終再生: 1年より前");
    expect(t({ kind: "range", from: d("2026-12-01"), to: null })).toBe("最終再生: 2026/12/01〜");
    expect(t({ kind: "range", from: d("2026-12-01"), to: d("2026-12-07") })).toBe(
      "最終再生: 2026/12/01〜2026/12/07",
    );
    expect(t({ kind: "range", from: null, to: d("2026-12-07") })).toBe("最終再生: 〜2026/12/07");
    expect(t({ kind: "exists" })).toBe("最終再生: あり");
    expect(t({ kind: "missing" })).toBe("最終再生: なし");
  });

  it("長さ", () => {
    const t = QUERY_FIELD_UI.duration.chipText;
    expect(t({ minMin: null, maxMin: 20 })).toBe("長さ: 〜20分");
    expect(t({ minMin: 60, maxMin: null })).toBe("長さ: 60分〜");
    expect(t({ minMin: 20, maxMin: 60 })).toBe("長さ: 20〜60分");
    expect(t({ minMin: 20, maxMin: 20 })).toBe("長さ: 20〜20分");
  });

  it("お気に入り・エラー・条件式", () => {
    expect(QUERY_FIELD_UI.bookmarked.chipText(true)).toBe("お気に入り: あり");
    expect(QUERY_FIELD_UI.bookmarked.chipText(false)).toBe("お気に入り: なし");
    expect(QUERY_FIELD_UI.error.chipText(true)).toBe("エラー: あり");
    expect(QUERY_FIELD_UI.error.chipText(false)).toBe("エラー: なし");
    expect(QUERY_FIELD_UI.extra.label).toBe("条件式");
    expect(QUERY_FIELD_UI.extra.chipText({ type: "bookmarked" })).toBe("お気に入り: あり");
  });
});

describe("conditionSentence", () => {
  const a: Condition = { type: "tag", tag: "ASMR" };
  const b: Condition = { type: "text", q: "耳かき" };
  const c: Condition = { type: "tagUnder", path: "cv" as TagPath };

  it("述語", () => {
    expect(conditionSentence(a)).toBe("タグ: ASMR");
    expect(conditionSentence(b)).toBe("キーワード: 耳かき");
    expect(conditionSentence(c)).toBe("タグ: cv/*");
    expect(conditionSentence({ type: "addedYear", year: "2024" })).toBe("追加日: 2024年");
    expect(conditionSentence({ type: "played", op: "within", days: 7 })).toBe("最終再生: 7日以内");
  });

  it("かっこ", () => {
    expect(conditionSentence({ type: "and", children: [a, b] })).toBe(
      "タグ: ASMR and キーワード: 耳かき",
    );
    expect(
      conditionSentence({ type: "or", children: [a, { type: "and", children: [b, c] }] }),
    ).toBe("タグ: ASMR or (キーワード: 耳かき and タグ: cv/*)");
    expect(
      conditionSentence({
        type: "and",
        children: [a, { type: "and", children: [b, c] }],
      }),
    ).toBe("タグ: ASMR and キーワード: 耳かき and タグ: cv/*");
    expect(
      conditionSentence({ type: "and", children: [a, { type: "or", children: [b, c] }] }),
    ).toBe("タグ: ASMR and (キーワード: 耳かき or タグ: cv/*)");
    expect(conditionSentence({ type: "not", child: { type: "and", children: [a, b] } })).toBe(
      "not (タグ: ASMR and キーワード: 耳かき)",
    );
    expect(conditionSentence({ type: "and", children: [a, { type: "or", children: [b] }] })).toBe(
      "タグ: ASMR and キーワード: 耳かき",
    );
    expect(conditionSentence({ type: "not", child: a })).toBe("not タグ: ASMR");
    expect(conditionSentence({ type: "not", child: { type: "or", children: [a, b] } })).toBe(
      "not (タグ: ASMR or キーワード: 耳かき)",
    );
    expect(
      conditionSentence({
        type: "and",
        children: [{ type: "not", child: a }, b],
      }),
    ).toBe("not タグ: ASMR and キーワード: 耳かき");
  });

  it("あり・なしの否定は反対の値", () => {
    expect(conditionSentence({ type: "not", child: { type: "bookmarked" } })).toBe(
      "お気に入り: なし",
    );
    expect(conditionSentence({ type: "not", child: { type: "played" } })).toBe("最終再生: なし");
    expect(conditionSentence({ type: "not", child: { type: "hasError" } })).toBe("エラー: なし");
    expect(
      conditionSentence({
        type: "not",
        child: { type: "played", op: "within", days: 30 },
      }),
    ).toBe("not 最終再生: 30日以内");
    expect(
      conditionSentence({ type: "not", child: { type: "not", child: { type: "bookmarked" } } }),
    ).toBe("お気に入り: あり");
  });

  it("長さの秒", () => {
    expect(conditionSentence({ type: "duration", op: "gte", sec: 90 })).toBe("長さ: 1分30秒〜");
    expect(conditionSentence({ type: "duration", op: "gte", sec: 45 })).toBe("長さ: 45秒〜");
    expect(conditionSentence({ type: "duration", op: "lte", sec: 1200 })).toBe("長さ: 〜20分");
  });
});

describe("QUERY_FIELD_UI.chipSegments", () => {
  it("ラベル・演算子・値に分かれ、つなげると chipText と同じ", () => {
    const extra = {
      type: "or" as const,
      children: [
        { type: "tag" as const, tag: "添い寝" },
        {
          type: "and" as const,
          children: [{ type: "tag" as const, tag: "癒し" }, { type: "played" as const }],
        },
      ],
    };
    const segments = QUERY_FIELD_UI.extra.chipSegments(extra);

    expect(segments.map((segment) => segment.text).join("")).toBe(
      QUERY_FIELD_UI.extra.chipText(extra),
    );
    expect(
      segments.filter((segment) => segment.kind === "op").map((segment) => segment.text),
    ).toEqual([" or ", "(", " and ", ")"]);
    expect(segments.filter((segment) => segment.kind === "label")).toHaveLength(3);
  });

  it("日付の欄は、先頭がラベル（追加日:）で、残りが値", () => {
    expect(QUERY_FIELD_UI.added.chipSegments({ kind: "within", days: 7 })).toEqual([
      { kind: "label", text: "追加日:" },
      { kind: "value", text: " 7日以内" },
    ]);
  });
});

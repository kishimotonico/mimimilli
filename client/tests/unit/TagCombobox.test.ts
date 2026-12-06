import { describe, expect, it } from "vitest";
import { buildTagIndex, matchTagOptions, normalizedTagSet } from "../../src/shared/ui/TagCombobox";

function optionsFor(
  input: string,
  suggestions: readonly string[],
  { excludeTags = [] }: { excludeTags?: readonly string[] } = {},
) {
  return matchTagOptions(buildTagIndex(suggestions), normalizedTagSet(excludeTags), input);
}

describe("matchTagOptions", () => {
  it("returns no options for empty input", () => {
    expect(optionsFor("", ["ASMR", "睡眠用"])).toEqual([]);
    expect(optionsFor("   ", ["ASMR", "睡眠用"])).toEqual([]);
  });

  it("limits matching suggestions to the first 8", () => {
    const suggestions = Array.from({ length: 10 }, (_, index) => `tag-${index + 1}`);

    expect(optionsFor("tag", suggestions)).toEqual([
      { kind: "suggestion", value: "tag-1" },
      { kind: "suggestion", value: "tag-2" },
      { kind: "suggestion", value: "tag-3" },
      { kind: "suggestion", value: "tag-4" },
      { kind: "suggestion", value: "tag-5" },
      { kind: "suggestion", value: "tag-6" },
      { kind: "suggestion", value: "tag-7" },
      { kind: "suggestion", value: "tag-8" },
      { kind: "create", value: "tag" },
    ]);
  });

  it("checks exact matches outside the visible top 8", () => {
    const suggestions = [
      "tag-1",
      "tag-2",
      "tag-3",
      "tag-4",
      "tag-5",
      "tag-6",
      "tag-7",
      "tag-8",
      "tag",
    ];

    expect(optionsFor("tag", suggestions)).toEqual([
      { kind: "suggestion", value: "tag-1" },
      { kind: "suggestion", value: "tag-2" },
      { kind: "suggestion", value: "tag-3" },
      { kind: "suggestion", value: "tag-4" },
      { kind: "suggestion", value: "tag-5" },
      { kind: "suggestion", value: "tag-6" },
      { kind: "suggestion", value: "tag-7" },
      { kind: "suggestion", value: "tag-8" },
    ]);
  });

  it("treats excludeTags as case-sensitive for flat tags", () => {
    expect(optionsFor("ASMR", ["ASMR", "Relax ASMR"], { excludeTags: ["asmr"] })).toEqual([
      { kind: "suggestion", value: "ASMR" },
      { kind: "suggestion", value: "Relax ASMR" },
    ]);
  });

  it("ignores case in suggestion search for flat tags", () => {
    expect(optionsFor("abc", ["ABC"]).filter((o) => o.kind === "suggestion")).toEqual([
      { kind: "suggestion", value: "ABC" },
    ]);
    expect(optionsFor("ABC", ["ABC"])).toEqual([{ kind: "suggestion", value: "ABC" }]);
  });

  it("ignores case in suggestion search for prefix/value tags", () => {
    expect(optionsFor("circle/ABC", ["Circle/ABC"])).toEqual([
      { kind: "suggestion", value: "Circle/ABC" },
    ]);
    expect(optionsFor("circle/abc", ["Circle/ABC"]).filter((o) => o.kind === "suggestion")).toEqual(
      [{ kind: "suggestion", value: "Circle/ABC" }],
    );
  });

  it("keeps exact-match identity case-sensitive even when search matches loosely", () => {
    // 検索の寛容さ（大文字小文字無視）と同一性の厳密さ（normalizeTag準拠）は独立。
    // "asmr" は既存の "ASMR" を候補として拾いつつ、厳密には別タグ扱いなので
    // create オプションも残る（Enterのデフォルト選択は先頭の候補になる）。
    expect(optionsFor("asmr", ["ASMR"])).toEqual([
      { kind: "suggestion", value: "ASMR" },
      { kind: "create", value: "asmr" },
    ]);
  });

  it("returns no options for non-normalizable input", () => {
    expect(optionsFor("a/", ["a/b"])).toEqual([]);
  });

  it("shows partial-match suggestions and create option", () => {
    expect(optionsFor("睡眠", ["ASMR", "睡眠用"])).toEqual([
      { kind: "suggestion", value: "睡眠用" },
      { kind: "create", value: "睡眠" },
    ]);
  });

  it("does not show create option on exact match", () => {
    expect(optionsFor("ASMR", ["ASMR", "Relax ASMR"])).toEqual([
      { kind: "suggestion", value: "ASMR" },
      { kind: "suggestion", value: "Relax ASMR" },
    ]);
  });

  it("does not show create option when the input cannot be normalized to a tag", () => {
    expect(optionsFor("a/", ["ASMR"])).toEqual([]);
  });
});

describe("buildTagIndex / matchTagOptions", () => {
  it("索引は正規化済みで、空・重複・正規化できない候補を除く（先に出た表記を残す）", () => {
    expect(
      buildTagIndex(["ASMR", " ASMR ", "", "睡眠用", "a/"]).map(({ tag, normalized }) => ({
        tag,
        normalized,
      })),
    ).toEqual([
      { tag: "ASMR", normalized: "ASMR" },
      { tag: "睡眠用", normalized: "睡眠用" },
    ]);
  });

  it("同じ索引で入力だけを替えて照合でき、除外タグの集合は正規化して照合する", () => {
    const index = buildTagIndex(["ASMR", "Relax ASMR", "睡眠用"]);
    const excluded = normalizedTagSet(["ASMR", "a/"]);
    expect([...excluded]).toEqual(["ASMR"]);

    expect(matchTagOptions(index, excluded, "ASMR")).toEqual([
      { kind: "suggestion", value: "Relax ASMR" },
    ]);
    expect(matchTagOptions(index, excluded, "睡眠")).toEqual([
      { kind: "suggestion", value: "睡眠用" },
      { kind: "create", value: "睡眠" },
    ]);
  });
});

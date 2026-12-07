import { describe, expect, it } from "vitest";
import { parseKeyword, type NormalizedTag, type TagPath } from "@mimimilli/shared";
import {
  buildCandidates,
  firstRow,
  lookupTermOf,
  viewRows,
  type NarrowInfo,
} from "../../src/features/palette/model/paletteCandidates";
import { buildSmartFolder } from "../helpers/smartFolders";

const folders = ["お気に入り", "ボイス別", "CV別", "ボイスドラマ", "ボイス集", "ボイス全部"].map(
  (name, index) => buildSmartFolder({ id: `sf-${index}`, name }),
);
const narrow: NarrowInfo = { destination: "お気に入り", count: 3, enabled: true };

describe("lookupTermOf", () => {
  it("除外でない最後の語。除外の語だけなら null", () => {
    expect(lookupTermOf(parseKeyword("霧島 耳かき -雨"))).toBe("耳かき");
    expect(lookupTermOf(parseKeyword("耳かき -雨"))).toBe("耳かき");
    expect(lookupTermOf(parseKeyword("-雨"))).toBeNull();
    expect(lookupTermOf([])).toBeNull();
  });
});

describe("viewRows", () => {
  it("定義の名前と入力を畳んで部分一致し、サイドバーの順に limit 件まで出す", () => {
    expect(viewRows(folders, "ぼいす", 3).map((row) => row.kind === "view" && row.label)).toEqual([
      "ボイス別",
      "ボイスドラマ",
      "ボイス集",
    ]);
    expect(viewRows(folders, "ｃｖ", 3).map((row) => row.kind === "view" && row.label)).toEqual([
      "CV別",
    ]);
  });
});

describe("buildCandidates", () => {
  const lookup = {
    under: { path: "cv" as TagPath, count: 4 },
    tags: [{ tag: "cv/霧島レイ" as NormalizedTag, count: 3 }],
    works: [{ id: "w", title: "作品", rjCode: null }],
  };

  it("ビュー → タグ（パターンが先頭）→ 作品 → 一覧を絞る の順", () => {
    const groups = buildCandidates({
      terms: parseKeyword("cv"),
      folders,
      lookup,
      narrow,
      recent: [],
    });
    expect(groups.map((group) => group.heading)).toEqual(["ビュー", "タグ", "作品", "一覧を絞る"]);
    expect(groups[1]!.rows.map((row) => row.kind)).toEqual(["under", "tag"]);
  });

  it("選択の先頭は、ほかの行があればそちら。「一覧を絞る」だけのときはそれ", () => {
    const withTags = buildCandidates({
      terms: parseKeyword("x"),
      folders: [],
      lookup,
      narrow,
      recent: [],
    });
    expect(firstRow(withTags)?.kind).toBe("under");
    const onlyNarrow = buildCandidates({
      terms: parseKeyword("-雨"),
      folders,
      lookup: null,
      narrow,
      recent: [],
    });
    expect(onlyNarrow.map((group) => group.heading)).toEqual(["一覧を絞る"]);
    expect(firstRow(onlyNarrow)?.kind).toBe("narrow");
  });

  it("一覧が読み込めていないあいだ、ビューは「読み込み中」の一言にする", () => {
    const groups = buildCandidates({ terms: [], folders: null, lookup: null, narrow, recent: [] });
    expect(groups).toEqual([{ heading: "ビュー", rows: [], note: "読み込み中" }]);
  });
});

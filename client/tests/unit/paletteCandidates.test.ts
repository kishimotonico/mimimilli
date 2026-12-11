import { describe, expect, it } from "vitest";
import { parseKeyword, type NormalizedTag, type TagPath } from "@mimimilli/shared";
import {
  buildCandidates,
  firstRow,
  lookupTermOf,
  playlistRows,
  viewRows,
  type NarrowInfo,
} from "../../src/features/palette/model/paletteCandidates";
import { buildPlaylist } from "../helpers/playlists";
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
      playlists: null,
      lookup,
      narrow,
      recent: [],
    });
    expect(groups.map((group) => group.heading)).toEqual(["ビュー", "タグ", "作品", "一覧を絞る"]);
    expect(groups[1]!.rows.map((row) => row.kind)).toEqual(["under", "tag"]);
  });

  it("プレイリストはビューの次。何も打っていないときは出さない", () => {
    const playlists = [buildPlaylist({ id: "a", name: "cvまとめ" })];
    const typed = buildCandidates({
      terms: parseKeyword("cv"),
      folders,
      playlists,
      lookup,
      narrow,
      recent: [],
    });
    expect(typed.map((group) => group.heading)).toEqual([
      "ビュー",
      "プレイリスト",
      "タグ",
      "作品",
      "一覧を絞る",
    ]);
    const empty = buildCandidates({
      terms: [],
      folders,
      playlists,
      lookup: null,
      narrow,
      recent: [],
    });
    expect(empty.map((group) => group.heading)).toEqual(["ビュー"]);
  });

  it("選択の先頭は、ほかの行があればそちら。「一覧を絞る」だけのときはそれ", () => {
    const withTags = buildCandidates({
      terms: parseKeyword("x"),
      folders: [],
      playlists: null,
      lookup,
      narrow,
      recent: [],
    });
    expect(firstRow(withTags)?.kind).toBe("under");
    const onlyNarrow = buildCandidates({
      terms: parseKeyword("-雨"),
      folders,
      playlists: null,
      lookup: null,
      narrow,
      recent: [],
    });
    expect(onlyNarrow.map((group) => group.heading)).toEqual(["一覧を絞る"]);
    expect(firstRow(onlyNarrow)?.kind).toBe("narrow");
  });

  it("一覧が読み込めていないあいだ、ビューは「読み込み中」の一言にする", () => {
    const groups = buildCandidates({
      terms: [],
      folders: null,
      playlists: null,
      lookup: null,
      narrow,
      recent: [],
    });
    expect(groups).toEqual([{ heading: "ビュー", rows: [], note: "読み込み中" }]);
  });
});

describe("playlistRows", () => {
  it("先頭一致 → 部分一致。同じならピン留め → していないもの → 非表示。非表示も出し、5件まで", () => {
    const rows = playlistRows(
      [
        buildPlaylist({ id: "partial", name: "夜の寝る前", position: 0 }),
        buildPlaylist({ id: "hidden", name: "寝落ち用", hidden: true, position: 1 }),
        buildPlaylist({ id: "plain", name: "寝る前", position: 2 }),
        buildPlaylist({ id: "pinned", name: "寝息", pinned: true, position: 3 }),
        buildPlaylist({ id: "none", name: "雨の日", position: 4 }),
      ],
      "寝る",
    );
    expect(rows.map((row) => row.kind === "playlist" && row.playlistId)).toEqual([
      "plain",
      "partial",
    ]);
    const all = playlistRows(
      [
        buildPlaylist({ id: "partial", name: "夜の寝る前", position: 0 }),
        buildPlaylist({ id: "hidden", name: "寝落ち用", hidden: true, position: 1 }),
        buildPlaylist({ id: "plain", name: "寝る", position: 2 }),
        buildPlaylist({ id: "pinned", name: "寝息", pinned: true, position: 3 }),
      ],
      "寝",
    );
    expect(all.map((row) => row.kind === "playlist" && row.playlistId)).toEqual([
      "pinned",
      "plain",
      "hidden",
      "partial",
    ]);
    expect(all[2]).toMatchObject({ hidden: true });
  });
});

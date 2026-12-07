import { japaneseSortKey, normalizeTagPath, type PathCount } from "@mimimilli/shared";
import { describe, expect, it } from "vitest";
import { samePrefixRows, tagCandidates } from "../../src/entities/library/model/tagCandidates";
import { buildGroupValueItem } from "../helpers/builders";
import { tagTerm } from "../helpers/queries";

const item = (value: string, count: number) =>
  buildGroupValueItem({ value, sortKey: japaneseSortKey(value), count });
const ITEMS = [
  item("癒し", 30),
  item("asmr", 20),
  item("asmr/バイノーラル", 5),
  item("asmr/耳かき", 3),
  item("cv/藤田茜", 4),
  item("cv/霧島レイ", 9),
  item("ーくん", 2),
];
const PATHS: PathCount[] = [
  { path: "asmr", count: 7 },
  { path: "cv", count: 12 },
];
const PREFIXES = [{ prefix: "cv", label: "CV", color: "cv", protected: true, order: 0 }] as const;

const texts = (rows: ReturnType<typeof tagCandidates>) =>
  rows.map((row) => `${row.not ? "NOT " : ""}${row.text}`);

describe("tagCandidates", () => {
  it("空の入力は全タグ。部分一致は japaneseSortKey で畳んだ読みで引く", () => {
    expect(tagCandidates("", ITEMS, PATHS, [])).toHaveLength(ITEMS.length);
    expect(texts(tagCandidates("ASMR/み", ITEMS, PATHS, []))).toEqual([]);
    expect(texts(tagCandidates("バイノ", ITEMS, PATHS, []))).toEqual(["asmr/バイノーラル"]);
    expect(texts(tagCandidates("ばいの", ITEMS, PATHS, []))).toEqual(["asmr/バイノーラル"]);
  });

  it("パス・prefix のラベルに当たり、その下に2つ以上あれば先頭に path/* の行（パスごとの作品数）", () => {
    for (const input of ["cv", "cv/", "CV"]) {
      const [first, ...rest] = tagCandidates(input, ITEMS, PATHS, PREFIXES);
      expect(first).toMatchObject({ text: "cv/*", count: 12, not: false });
      expect(first!.term).toEqual({ kind: "under", path: "cv" });
      expect(rest.every((row) => row.term.kind === "tag")).toBe(true);
    }
    const single = tagCandidates("asmr/バイ", ITEMS, PATHS, []);
    expect(single.some((row) => row.term.kind === "under")).toBe(false);
  });

  it("入力と完全に一致するタグがあれば、パターンより先に置く。無ければパターンが先頭", () => {
    const rows = tagCandidates("asmr", ITEMS, PATHS, []);

    expect(rows.slice(0, 2).map((row) => row.text)).toEqual(["asmr", "asmr/*"]);
    expect(rows[0]!.term).toEqual({ kind: "tag", tag: "asmr" });
    expect(tagCandidates("cv", ITEMS, PATHS, [])[0]!.text).toBe("cv/*");
  });

  it("完全一致のタグは、候補の上限で切られる位置にあっても先頭に出る", () => {
    const many = [...Array.from({ length: 60 }, (_, i) => item(`x${i}`, 100 - i)), item("x", 1)];
    const rows = tagCandidates("x", many, [], []);

    expect(rows[0]).toMatchObject({ text: "x", count: 1 });
  });

  it("反対側に入っていて値一覧に載らないタグも、完全一致なら先頭に出る", () => {
    const items = [item("asmr/a", 2), item("asmr/b", 1)];
    const rows = tagCandidates("asmr", items, [{ path: "asmr", count: 3 }], [], [tagTerm("asmr")]);

    expect(rows.map((row) => [row.text, row.count])).toEqual([
      ["asmr", null],
      ["asmr/*", 3],
      ["asmr/a", 2],
      ["asmr/b", 1],
    ]);
  });

  it("先頭の -・－・ー は NOT。残りで引き、後ろが空なら候補なし。-cv の先頭は cv/* の NOT", () => {
    for (const mark of ["-", "－"]) {
      const rows = tagCandidates(`${mark}癒し`, ITEMS, PATHS, []);
      expect(texts(rows)).toEqual(["NOT 癒し"]);
    }
    expect(tagCandidates("-", ITEMS, PATHS, [])).toEqual([]);
    expect(tagCandidates("- ", ITEMS, PATHS, [])).toEqual([]);
    expect(texts(tagCandidates("-cv", ITEMS, PATHS, []))[0]).toBe("NOT cv/*");
  });

  it("名前が長音で始まるタグは、NOT の行の下に含むの行として出る", () => {
    const rows = tagCandidates("ーくん", ITEMS, PATHS, []);

    expect(texts(rows)).toEqual(["NOT ーくん", "ーくん"]);
    expect(rows.map((row) => row.not)).toEqual([true, false]);
  });
});

describe("tagCandidates: 検索条件に入っている項の補い", () => {
  const known = [tagTerm("ASMR"), { kind: "under" as const, path: normalizeTagPath("cv")! }];

  it("値一覧に載らない NOT のタグも、入力に当たれば件数なしの行で出る。載っているものは重ねない", () => {
    const rows = tagCandidates("asmr", ITEMS, PATHS, [], known);

    expect(rows.map((row) => [row.text, row.count])).toEqual([
      ["asmr", 20],
      ["ASMR", null],
      ["asmr/*", 7],
      ["asmr/バイノーラル", 5],
      ["asmr/耳かき", 3],
    ]);
  });

  it("パターンも、入力が path に当たれば件数なしの行で出る（値一覧の paths に無いとき）", () => {
    const rows = tagCandidates("cv", ITEMS, [], [], known);

    expect(rows.map((row) => [row.text, row.count])).toContainEqual(["cv/*", null]);
  });

  it("NOT で打っても、含む側に入っている項は同じ行を重ねない", () => {
    const rows = tagCandidates("-asmr", ITEMS, PATHS, [], known);

    expect(rows.filter((row) => row.text === "ASMR")).toHaveLength(1);
    expect(rows.find((row) => row.text === "ASMR")).toMatchObject({ not: true, count: null });
  });
});

describe("tagCandidates: 下のタグの数え方", () => {
  it("パターンの行と同じく prefix の大文字小文字を区別しない", () => {
    const items = [item("ASMR/a", 2), item("ASMR/b", 1)];
    const paths = [{ path: "asmr", count: 3 }];

    expect(tagCandidates("asmr", items, paths, [])[0]).toMatchObject({ text: "asmr/*", count: 3 });
    expect(samePrefixRows(tagTerm("asmr/z"), items, paths).map((row) => row.text)).toEqual([
      "asmr/*",
      "ASMR/a",
      "ASMR/b",
    ]);
  });
});

describe("samePrefixRows", () => {
  it("同じ親の下のタグとパターン（先頭）。自分は除く", () => {
    const rows = samePrefixRows(tagTerm("cv/藤田茜"), ITEMS, PATHS);

    expect(rows.map((row) => row.text)).toEqual(["cv/*", "cv/霧島レイ"]);
  });

  it("/ の無いタグは、その名前の下のタグ（大文字小文字は無視）", () => {
    const rows = samePrefixRows(tagTerm("ASMR"), ITEMS, PATHS);

    expect(rows.map((row) => row.text)).toEqual(["asmr/*", "asmr/バイノーラル", "asmr/耳かき"]);
  });

  it("兄弟が無ければ空", () => {
    expect(samePrefixRows(tagTerm("癒し"), ITEMS, PATHS)).toEqual([]);
  });
});

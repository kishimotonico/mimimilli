import assert from "node:assert/strict";
import { test } from "node:test";
import {
  changedFields,
  EMPTY_QUERY,
  extraParts,
  formatKeyword,
  isBookmarkedOnlyQuery,
  isHasErrorOnlyQuery,
  libraryQuerySchema,
  parseKeyword,
  QUERY_FIELDS,
  queryToCondition,
  sameQuery,
  singleFieldOf,
  singleTagOfQuery,
  usesBookmarkedQuery,
  type Condition,
  type KeywordTerm,
  type LibraryQuery,
  type QueryField,
  type QueryFieldDef,
} from "@mimimilli/shared";
import { and, or, tag as tagCondition } from "./helpers/conditionTree.ts";

const parse = (query: unknown) => libraryQuerySchema.safeParse(query);
const accepted = (overrides: object): LibraryQuery => {
  const result = parse({ ...EMPTY_QUERY, ...overrides });
  assert.ok(result.success, JSON.stringify(result.error?.issues));
  return result.data;
};
const rejected = (overrides: object) =>
  assert.equal(parse({ ...EMPTY_QUERY, ...overrides }).success, false, JSON.stringify(overrides));

const term = (text: string, exclude = false): KeywordTerm => ({ text, exclude });
const tagTerm = (name: string) => ({ kind: "tag" as const, tag: name });

function rng(seed: number): () => number {
  let state = seed;
  return () => {
    state = Math.imul(state ^ (state >>> 15), state | 1);
    state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}

test("parseKeyword / formatKeyword: 除外・フレーズ・全角の印・引用符の種類", () => {
  assert.deepEqual(parseKeyword('耳かき -雨 "a b" -"耳かき 雨" "-雨" -'), [
    term("耳かき"),
    term("雨", true),
    term("a b"),
    term("耳かき 雨", true),
    term("-雨"),
  ]);
  assert.deepEqual(parseKeyword("a-b　－c ーd"), [term("a-b"), term("c", true), term("d", true)]);
  assert.deepEqual(parseKeyword("“a b” ＂c d”"), [term("a b"), term("c d")]);
  assert.equal(
    formatKeyword([term("a b"), term("-x"), term("ーy"), term("z", true)]),
    '"a b" "-x" "ーy" -z',
  );
});

test("キーワードの検証を通る語の並びは、formatKeyword → parseKeyword で元に戻る", () => {
  const random = rng(20260607);
  const alphabet = [
    "a",
    "A",
    "b",
    "B",
    "雨",
    "耳",
    "-",
    "－",
    "ー",
    "ｰ",
    " ",
    "　",
    "\t",
    "x",
    "ｱ",
    "ア",
    "あ",
    "ﾊ",
    "ハ",
    "は",
    "1",
    "１",
  ];
  let checked = 0;
  for (let round = 0; round < 6000; round++) {
    const terms = Array.from({ length: Math.floor(random() * 5) }, () => ({
      text: Array.from(
        { length: Math.floor(random() * 5) },
        () => alphabet[Math.floor(random() * alphabet.length)]!,
      )
        .join("")
        .trim(),
      exclude: random() < 0.4,
    }));
    const result = parse({ ...EMPTY_QUERY, keyword: terms });
    if (!result.success || result.data.keyword === null) continue;
    checked++;
    assert.deepEqual(parseKeyword(formatKeyword(result.data.keyword)), result.data.keyword);
  }
  assert.ok(checked >= 3000, `検証を通った並びが少ない: ${checked}`);
});

test("キーワードの欄: 空の語は落とし、読みが同じ語は後を落とし、語が無ければ null", () => {
  assert.equal(accepted({ keyword: [] }).keyword, null);
  assert.equal(accepted({ keyword: [term("")] }).keyword, null);
  assert.deepEqual(
    accepted({ keyword: [term("ASMR"), term("asmr"), term("あ"), term("ア")] }).keyword,
    [term("ASMR"), term("あ")],
  );
});

test("キーワードの欄: 引用符・前後の空白・含むと除外の両方・11語目は弾く", () => {
  rejected({ keyword: [term('a"b')] });
  rejected({ keyword: [term("a“b")] });
  rejected({ keyword: [term(" a")] });
  rejected({ keyword: [term("a ")] });
  rejected({ keyword: [term("雨"), term("雨", true)] });
  rejected({ keyword: [term("ア"), term("あ", true)] });
  const words = Array.from({ length: 11 }, (_, i) => term(`w${i}`));
  rejected({ keyword: words });
  assert.equal(accepted({ keyword: words.slice(0, 10) }).keyword?.length, 10);
});

test("日付の欄の境界", () => {
  const within = (days: number) => ({ added: { kind: "within", days } });
  rejected(within(0));
  rejected(within(36501));
  rejected({ added: { kind: "before", days: 1.5 } });
  accepted(within(1));
  accepted(within(36500));
  rejected({ added: { kind: "year", year: "1969" } });
  rejected({ added: { kind: "year", year: "9999" } });
  accepted({ added: { kind: "year", year: "1970" } });
  accepted({ added: { kind: "year", year: "9998" } });
  const range = (from: string | null, to: string | null) => ({ kind: "range", from, to });
  rejected({ added: range(null, null) });
  rejected({ added: range("2023-02-29", null) });
  rejected({ lastPlayed: range("1969-12-31", null) });
  rejected({ lastPlayed: range("2024-01-02", "2024-01-01") });
  accepted({ lastPlayed: range("2024-01-01", "2024-01-01") });
  accepted({ lastPlayed: range(null, "9998-12-31") });
  accepted({ lastPlayed: { kind: "exists" } });
  rejected({ lastPlayed: { kind: "exists", days: 1 } });
});

test("長さの欄の境界", () => {
  const duration = (minMin: number | null, maxMin: number | null) => ({
    duration: { minMin, maxMin },
  });
  rejected(duration(0, 6001));
  rejected(duration(-1, null));
  rejected(duration(30, 20));
  rejected(duration(1.5, null));
  accepted(duration(20, 20));
  assert.deepEqual(accepted(duration(0, 6000)).duration, { minMin: null, maxMin: 6000 });
  assert.deepEqual(accepted(duration(0, 0)).duration, { minMin: null, maxMin: 0 });
  assert.equal(accepted(duration(0, null)).duration, null);
  assert.deepEqual(accepted(duration(1, 6000)).duration, { minMin: 1, maxMin: 6000 });
  assert.equal(accepted(duration(null, null)).duration, null);
});

test("タグの欄の境界: 正規化・重複・上限・衝突・未知のキー", () => {
  const all = (...names: string[]) => ({ tags: { all: names.map(tagTerm), none: [] } });
  assert.deepEqual(
    accepted({ tags: { all: [tagTerm(" CV/ 水瀬 "), tagTerm("cv/水瀬")], none: [] } }).tags.all,
    [tagTerm("cv/水瀬")],
  );
  assert.deepEqual(
    accepted({ tags: { all: [{ kind: "under", path: " CV " }], none: [] } }).tags.all,
    [{ kind: "under", path: "cv" }],
  );
  rejected({ tags: { all: [tagTerm("cv/*")], none: [] } });
  rejected({ tags: { all: [tagTerm("@year/2024")], none: [] } });
  rejected({ tags: { all: [{ kind: "under", path: "cv/*" }], none: [] } });
  rejected({ tags: { all: [tagTerm("a")], none: [tagTerm("a")] } });
  rejected({ tags: { all: [{ kind: "under", path: "a" }], none: [{ kind: "under", path: "a" }] } });
  accepted({ tags: { all: [tagTerm("a")], none: [{ kind: "under", path: "a" }] } });
  rejected({ tags: { all: [], none: [], any: [] } });
  const names = Array.from({ length: 81 }, (_, i) => `t${i}`);
  accepted(all(...names.slice(0, 80)));
  rejected(all(...names));
  rejected({ tags: { all: names.slice(0, 40).map(tagTerm), none: names.slice(40).map(tagTerm) } });
});

test("検索条件は strict で、未知の欄を弾く。入れた順を保つ", () => {
  rejected({ unknown: 1 });
  assert.equal(parse({ ...EMPTY_QUERY, bookmarked: "yes" }).success, false);
  const query = accepted({
    keyword: [term("b"), term("a")],
    tags: { all: [tagTerm("z"), tagTerm("a")], none: [] },
  });
  assert.deepEqual(
    query.keyword?.map((t) => t.text),
    ["b", "a"],
  );
  assert.deepEqual(
    query.tags.all.map((t) => (t.kind === "tag" ? t.tag : t.path)),
    ["z", "a"],
  );
});

test("queryToCondition: 欄ごとの写し", () => {
  const query = accepted({
    keyword: [term("a"), term("b", true)],
    tags: { all: [tagTerm("x"), { kind: "under", path: "cv" }], none: [tagTerm("y")] },
    added: { kind: "range", from: "2024-01-01", to: null },
    lastPlayed: { kind: "before", days: 30 },
    duration: { minMin: 20, maxMin: 60 },
    bookmarked: false,
    error: true,
    extra: or(tagCondition("e1"), tagCondition("e2")),
  });
  assert.deepEqual(queryToCondition(query, { by: { kind: "addedYear" }, value: "2025" }), {
    type: "and",
    children: [
      { type: "text", q: "a" },
      { type: "not", child: { type: "text", q: "b" } },
      { type: "tag", tag: "x" },
      { type: "tagUnder", path: "cv" },
      { type: "not", child: { type: "tag", tag: "y" } },
      { type: "addedRange", from: "2024-01-01" },
      { type: "played", op: "before", days: 30 },
      { type: "duration", op: "gte", sec: 1200 },
      { type: "duration", op: "lte", sec: 3600 },
      { type: "not", child: { type: "bookmarked" } },
      { type: "hasError" },
      or(tagCondition("e1"), tagCondition("e2")),
      { type: "addedYear", year: "2025" },
    ],
  });
  assert.deepEqual(queryToCondition(EMPTY_QUERY), { type: "and", children: [] });
  assert.deepEqual(queryToCondition(accepted({ lastPlayed: { kind: "missing" } })), {
    type: "and",
    children: [{ type: "not", child: { type: "played" } }],
  });
});

test("欄を上限まで埋めた検索条件と選んだ値で、ルートの子は100以下", () => {
  const query = accepted({
    keyword: Array.from({ length: 10 }, (_, i) => term(`w${i}`, i % 2 === 0)),
    tags: {
      all: Array.from({ length: 40 }, (_, i) => tagTerm(`a${i}`)),
      none: Array.from({ length: 40 }, (_, i) => ({ kind: "under", path: `n${i}` })),
    },
    added: { kind: "range", from: "2024-01-01", to: "2024-12-31" },
    lastPlayed: { kind: "range", from: "2024-01-01", to: "2024-12-31" },
    duration: { minMin: 0, maxMin: 6000 },
    bookmarked: true,
    error: true,
    extra: and(
      ...Array.from({ length: 100 }, (_, i) => or(tagCondition(`e${i}`), tagCondition(`f${i}`))),
    ),
  });
  const root = queryToCondition(query, { by: { kind: "tag" }, value: "選んだ" });
  assert.equal(root.type, "and");
  assert.ok(
    root.type === "and" && root.children.length <= 100,
    String(root.type === "and" && root.children.length),
  );
});

test("sameQuery / changedFields: タグの順・キーワードの打った順・extra のルートの子の順は同じ", () => {
  const a = accepted({
    keyword: [term("a"), term("b", true), term("c")],
    tags: { all: [tagTerm("x"), tagTerm("y")], none: [tagTerm("z")] },
    extra: and(or(tagCondition("p"), tagCondition("q")), or(tagCondition("r"), tagCondition("s"))),
  });
  const b = accepted({
    keyword: [term("c"), term("a"), term("b", true)],
    tags: { all: [tagTerm("y"), tagTerm("x")], none: [tagTerm("z")] },
    extra: and(or(tagCondition("r"), tagCondition("s")), or(tagCondition("p"), tagCondition("q"))),
  });
  assert.ok(sameQuery(a, b));
  assert.deepEqual(changedFields(a, b), []);
  const c = accepted({ ...b, keyword: [term("c"), term("a"), term("b")], bookmarked: true });
  assert.deepEqual(changedFields(a, c), ["keyword", "bookmarked"]);
  assert.deepEqual(
    changedFields(EMPTY_QUERY, accepted({ duration: { minMin: 1, maxMin: null } })),
    ["duration"],
  );
  assert.deepEqual(extraParts(null), []);
  assert.deepEqual(extraParts(tagCondition("a") as Condition), [tagCondition("a")]);
});

test("QUERY_FIELDS は欄の名前を全部持つ表で、1つ欠けると型検査で分かる", () => {
  assert.deepEqual(Object.keys(QUERY_FIELDS).sort(), Object.keys(EMPTY_QUERY).sort());
  const { tags: _omitted, ...rest } = QUERY_FIELDS;
  // @ts-expect-error 欄が1つ足りない表は型エラーになる
  const incomplete: { [K in QueryField]: QueryFieldDef<LibraryQuery[K]> } = rest;
  assert.ok(incomplete);
});

test("空でない欄が1つだけのとき、その欄の名前を返す", () => {
  assert.equal(singleFieldOf(EMPTY_QUERY), null);
  assert.equal(singleFieldOf(accepted({ bookmarked: false })), "bookmarked");
  assert.equal(
    singleFieldOf(accepted({ tags: { all: [tagTerm("a")], none: [tagTerm("b")] } })),
    "tags",
  );
  assert.equal(singleFieldOf(accepted({ bookmarked: true, error: true })), null);
  assert.equal(
    singleFieldOf(accepted({ extra: or(tagCondition("a"), tagCondition("b")) })),
    "extra",
  );
});

test("形の判定", () => {
  assert.ok(isBookmarkedOnlyQuery(accepted({ bookmarked: true })));
  assert.ok(!isBookmarkedOnlyQuery(accepted({ bookmarked: false })));
  assert.ok(!isBookmarkedOnlyQuery(accepted({ bookmarked: true, error: true })));
  assert.ok(isHasErrorOnlyQuery(accepted({ error: true })));
  assert.equal(singleTagOfQuery(accepted({ tags: { all: [tagTerm("a")], none: [] } })), "a");
  assert.equal(
    singleTagOfQuery(accepted({ tags: { all: [tagTerm("a")], none: [tagTerm("b")] } })),
    null,
  );
  assert.equal(
    singleTagOfQuery(accepted({ tags: { all: [{ kind: "under", path: "cv" }], none: [] } })),
    null,
  );
  assert.ok(usesBookmarkedQuery(accepted({ bookmarked: false })));
  assert.ok(usesBookmarkedQuery(accepted({ extra: and({ type: "bookmarked" }) })));
  assert.ok(!usesBookmarkedQuery(EMPTY_QUERY));
});

test("extra の空の and は null に畳み、欄だけの形の判定と比べ方が食い違わない", () => {
  const withEmptyExtra = accepted({ bookmarked: true, extra: and() });
  assert.equal(withEmptyExtra.extra, null);
  assert.ok(isBookmarkedOnlyQuery(withEmptyExtra));
  assert.ok(sameQuery(withEmptyExtra, accepted({ bookmarked: true })));
});

test("重複を落とす前の生の配列にも上限がある", () => {
  rejected({ keyword: Array.from({ length: 41 }, () => term("a")) });
  const tags = (n: number) => Array.from({ length: n }, () => tagTerm("a"));
  accepted({ tags: { all: tags(320), none: [] } });
  rejected({ tags: { all: tags(321), none: [] } });
  rejected({ tags: { all: [], none: tags(321) } });
});

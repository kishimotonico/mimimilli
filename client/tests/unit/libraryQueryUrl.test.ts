// 検索条件と URL の往復（ADR-0049）。固定の例と、乱数で作った検索条件の性質テスト。
import {
  EMPTY_QUERY,
  libraryQuerySchema,
  sameQuery,
  type Condition,
  type LibraryQuery,
} from "@mimimilli/shared";
import { describe, expect, it, vi } from "vitest";
import { paramsToQuery, queryToParams } from "../../src/entities/navigation/model/libraryQueryUrl";
import {
  parseNavigationUrl,
  serializeNavigationUrl,
  type NavigationUrlState,
} from "../../src/entities/navigation/model/navigationUrl";
import { formatSearch, parseSearch } from "../../src/entities/navigation/model/urlParams";

const parse = (query: unknown): LibraryQuery => {
  const result = libraryQuerySchema.safeParse(query);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data;
};

/** 検索条件 → パラメーター → 文字列 → パラメーター → 検索条件 */
function roundTrip(query: LibraryQuery): LibraryQuery | null {
  const search = formatSearch(queryToParams(query));
  const parsed = paramsToQuery(parseSearch(search).params);
  expect(parsed.warnings).toEqual([]);
  return parsed.query;
}

const or = (...children: Condition[]): Condition => ({ type: "or", children });

const FULL: LibraryQuery = parse({
  keyword: [
    { text: "耳かき", exclude: false },
    { text: "雨 の 音", exclude: false },
    { text: "a&b=c#d%e+f?", exclude: true },
  ],
  tags: {
    all: [
      { kind: "tag", tag: "a&b=c#d%e+f?" },
      { kind: "tag", tag: "ASMR" },
      { kind: "under", path: "cv" },
    ],
    none: [
      { kind: "tag", tag: "x y+z" },
      { kind: "under", path: "aa/bb" },
    ],
  },
  added: { kind: "range", from: "2026-12-01", to: "2026-12-07" },
  lastPlayed: { kind: "before", days: 30 },
  duration: { minMin: 20, maxMin: 60 },
  bookmarked: true,
  error: false,
  extra: {
    type: "and",
    children: [
      or(
        { type: "tag", tag: "添い寝" },
        { type: "not", child: { type: "tag", tag: "a&b=c#d%e+f?" } },
      ),
      { type: "not", child: or({ type: "text", q: "雨 & 風" }, { type: "tag", tag: "癒し" }) },
    ],
  },
});

describe("検索条件の URL（固定の例）", () => {
  it("全部の欄を埋めた検索条件が、URL に書いて読み戻すと同じになる（+・空白・パターン・ex を含む）", () => {
    const state: NavigationUrlState = {
      mode: "library",
      library: { folderId: "added", group: null, query: FULL, selectedWorkId: null },
    };

    const url = serializeNavigationUrl(state);
    const parsed = parseNavigationUrl(url);

    expect(parsed.warnings).toEqual([]);
    expect(parsed.state).toEqual(state);
    expect(parsed.canonicalUrl).toBe(url);
  });

  it("欄の順は固定で、値は : と / 以外を逃がす。+ は %2B、空白は %20", () => {
    const query = parse({
      ...EMPTY_QUERY,
      keyword: [{ text: "耳かき", exclude: false }],
      tags: { all: [{ kind: "tag", tag: "a+b" }], none: [{ kind: "under", path: "cv" }] },
      added: { kind: "within", days: 7 },
      lastPlayed: { kind: "range", from: "2026-12-01", to: null },
      duration: { minMin: null, maxMin: 20 },
      error: true,
    });

    expect(formatSearch(queryToParams(query))).toBe(
      `kw=${encodeURIComponent("耳かき")}&tag=a%2Bb&not=cv/*&added=7d&played=2026-12-01~&len=~20&err=1`,
    );
    expect(formatSearch([["kw", "a b"]])).toBe("kw=a%20b");
  });

  it("保存の条件を全部外した空の検索条件は none だけを書き、読み戻せる", () => {
    expect(formatSearch(queryToParams(EMPTY_QUERY))).toBe("none");
    expect(roundTrip(EMPTY_QUERY)).toEqual(EMPTY_QUERY);
  });

  it("日付・年・状態の書き方を読み戻す", () => {
    const query = parse({
      ...EMPTY_QUERY,
      added: { kind: "year", year: "2024" },
      lastPlayed: { kind: "missing" },
    });
    expect(formatSearch(queryToParams(query))).toBe("added=2024&played=0");
    expect(roundTrip(query)).toEqual(query);
    expect(
      roundTrip(parse({ ...EMPTY_QUERY, lastPlayed: { kind: "exists" } }))?.lastPlayed,
    ).toEqual({
      kind: "exists",
    });
    expect(
      roundTrip(parse({ ...EMPTY_QUERY, added: { kind: "before", days: 30 } }))?.added,
    ).toEqual({ kind: "before", days: 30 });
  });
});

describe("パラメーターの読み方（group・work・sel を含む）", () => {
  it("+ は空白に読み替えない（ライブラリの group・work）", () => {
    const parsed = parseNavigationUrl("/library/by-tag?group=a%2Bb+c&work=RJ+1");

    expect(parsed.state).toMatchObject({
      mode: "library",
      library: { group: "a+b+c", selectedWorkId: "RJ+1" },
    });
  });

  it("書く側も + を %2B にする。group・work の往復で変わらない", () => {
    const state: NavigationUrlState = {
      mode: "library",
      library: { folderId: "by-tag", group: "a+b c", query: null, selectedWorkId: "RJ+1" },
    };
    const url = serializeNavigationUrl(state);

    expect(url).toBe("/library/by-tag?group=a%2Bb%20c&work=RJ%2B1");
    expect(parseNavigationUrl(url).state).toEqual(state);
  });

  it("ファイルの sel も + を空白にしない", () => {
    const parsed = parseNavigationUrl("/files/a?sel=a/b+c");

    expect(parsed.state).toEqual({
      mode: "files",
      files: { relPath: ["a"], selectedRelPath: ["a", "b+c"] },
    });
  });

  it("値に = を含んでも最初の = で分ける", () => {
    expect(parseSearch("kw=a=b&x").params).toEqual([
      ["kw", "a=b"],
      ["x", ""],
    ]);
  });
});

describe("読めないパラメーターと検証を通らない組み合わせ", () => {
  it("読めない欄だけ外し、残りは使う。理由は warnings に積む", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const parsed = parseNavigationUrl("/library/all?added=abc&len=x&err=1&fav=maybe&kw=%E9%9B%A8");

    expect(parsed.state).toMatchObject({
      library: {
        query: {
          keyword: [{ text: "雨", exclude: false }],
          error: true,
          added: null,
          duration: null,
        },
      },
    });
    expect(parsed.warnings).toHaveLength(3);
    warn.mockRestore();
  });

  it("検証を通らない組み合わせは、欄を全部外して保存どおり（null）に戻す", () => {
    const words = Array.from({ length: 11 }, (_, i) => `w${i}`).join(" ");
    const parsed = parseNavigationUrl(`/library/all?kw=${encodeURIComponent(words)}&err=1`);

    expect(parsed.state).toMatchObject({ library: { query: null } });
    expect(parsed.warnings).toHaveLength(1);
    expect(parsed.canonicalUrl).toBe("/library/all");
  });

  it("含むと除外の両方に同じタグがあると保存どおりに戻る", () => {
    const parsed = parseNavigationUrl("/library/all?tag=ASMR&not=ASMR");

    expect(parsed.state).toMatchObject({ library: { query: null } });
  });

  it("壊れた ex の JSON は外す", () => {
    const parsed = parseNavigationUrl("/library/all?ex=%7Bbroken&fav=1");

    expect(parsed.state).toMatchObject({ library: { query: { bookmarked: true, extra: null } } });
    expect(parsed.warnings.length).toBeGreaterThanOrEqual(1);
  });

  it("壊れた % の並びのパラメーターだけを外し、残りは使って warn する", () => {
    const parsed = parseNavigationUrl("/library/all?kw=%E3%81&tag=a");

    expect(parsed.state).toMatchObject({
      library: { query: { keyword: null, tags: { all: [{ kind: "tag", tag: "a" }] } } },
    });
    expect(parsed.warnings).toHaveLength(1);
    expect(parsed.warnings[0]).toContain("%E3%81");
  });

  it("重なった欄のパラメーターは1つ目だけを使い、捨てたことを warn する", () => {
    const parsed = parseNavigationUrl("/library/all?kw=a&kw=b&added=7d&added=30d&fav=1");

    expect(parsed.state).toMatchObject({
      library: {
        query: { keyword: [{ text: "a", exclude: false }], added: { kind: "within", days: 7 } },
      },
    });
    expect(parsed.warnings).toHaveLength(2);
  });

  it("今の tags= と q= は読まず、条件なしで開く", () => {
    const parsed = parseNavigationUrl("/library/all?tags=ASMR&q=%E9%9B%A8");

    expect(parsed.state).toEqual({
      mode: "library",
      library: { folderId: "all", group: null, query: null, selectedWorkId: null },
    });
    expect(parsed.canonicalUrl).toBe("/library/all");
  });

  it("欄のパラメーターが1つも無ければ保存どおり（null）", () => {
    expect(paramsToQuery(parseSearch("group=x&work=y").params).query).toBeNull();
  });
});

// 乱数（固定の種）で検索条件を作り、URL を通しても正規形に戻ることを確かめる。
function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CHARS = [
  "a",
  "B",
  "z",
  "0",
  "9",
  "&",
  "=",
  "#",
  "%",
  "+",
  "?",
  " ",
  "日",
  "本",
  "語",
  "/",
  ":",
  '"',
  "-",
  "~",
  "'",
  ",",
  "{",
  "}",
];

function randomText(random: () => number, min = 1): string {
  const length = min + Math.floor(random() * 6);
  return Array.from({ length }, () => CHARS[Math.floor(random() * CHARS.length)]!).join("");
}

// 述語の池と木の作り方は server/tests/normalizeQuery.test.ts の randomTree と同じ形。入れ子の not・and・or、
// 日付・長さの述語、欄へ寄せられて extra に残らない述語（タグ・語・お気に入りなど）を含む
const PREDICATES: Condition[] = [
  { type: "tag", tag: "a" },
  { type: "tag", tag: "b" },
  { type: "tag", tag: "a&b=c#d%e+f?" },
  { type: "tagUnder", path: "cv" as never },
  { type: "tagUnder", path: "x/y" as never },
  { type: "text", q: "雨" },
  { type: "text", q: "a b" },
  { type: "text", q: "=&+#%" },
  { type: "bookmarked" },
  { type: "hasError" },
  { type: "played" },
  { type: "played", op: "within", days: 7 },
  { type: "played", op: "before", days: 30 },
  { type: "playedRange", from: "2026-01-01" as never },
  { type: "added", op: "within", days: 30 },
  { type: "added", op: "before", days: 400 },
  { type: "addedYear", year: "2025" },
  { type: "addedRange", from: "2026-01-01" as never, to: "2026-02-01" as never },
  { type: "duration", op: "gte", sec: 600 },
  { type: "duration", op: "lte", sec: 1800 },
  { type: "duration", op: "gte", sec: 90 },
];

function randomTree(random: () => number, depth: number): Condition {
  const roll = random();
  if (depth === 0 || roll < 0.35) return PREDICATES[Math.floor(random() * PREDICATES.length)]!;
  if (roll < 0.5) return { type: "not", child: randomTree(random, depth - 1) };
  const children = Array.from({ length: 1 + Math.floor(random() * 3) }, () =>
    randomTree(random, depth - 1),
  );
  return roll < 0.75 ? { type: "and", children } : { type: "or", children };
}

function randomQuery(random: () => number): unknown {
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;
  const raw: Record<string, unknown> = {
    ...EMPTY_QUERY,
    tags: { all: [], none: [] },
  };
  if (random() < 0.5) {
    raw.keyword = Array.from({ length: 1 + Math.floor(random() * 3) }, () => ({
      text: randomText(random).replace(/["]/g, ""),
      exclude: random() < 0.3,
    }));
  }
  const tagTerm = () =>
    random() < 0.7
      ? {
          kind: "tag",
          tag: `${randomText(random)}${random() < 0.5 ? `/${randomText(random)}` : ""}`,
        }
      : { kind: "under", path: randomText(random) };
  raw.tags = {
    all: Array.from({ length: Math.floor(random() * 3) }, tagTerm),
    none: Array.from({ length: Math.floor(random() * 3) }, tagTerm),
  };
  if (random() < 0.4) {
    raw.added = pick([
      { kind: "within", days: 1 + Math.floor(random() * 365) },
      { kind: "before", days: 1 + Math.floor(random() * 365) },
      { kind: "year", year: "2024" },
      { kind: "range", from: "2026-01-02", to: null },
      { kind: "range", from: null, to: "2026-12-31" },
      { kind: "range", from: "2026-01-02", to: "2026-12-31" },
    ]);
  }
  if (random() < 0.4) {
    raw.lastPlayed = pick([
      { kind: "exists" },
      { kind: "missing" },
      { kind: "within", days: 30 },
      { kind: "before", days: 7 },
      { kind: "range", from: "2026-01-02", to: "2026-02-03" },
    ]);
  }
  if (random() < 0.3)
    raw.duration = pick([
      { minMin: 5, maxMin: null },
      { minMin: null, maxMin: 20 },
      { minMin: 20, maxMin: 60 },
    ]);
  if (random() < 0.3) raw.bookmarked = random() < 0.5;
  if (random() < 0.3) raw.error = random() < 0.5;
  if (random() < 0.6) raw.extra = randomTree(random, 1 + Math.floor(random() * 5));
  return raw;
}

describe("検索条件の URL（性質）", () => {
  it("正規形の検索条件は、URL を通しても同じ正規形に戻る（文字は &=#%+? と空白・引用符・日本語を含む）", () => {
    const random = rng(20261207);
    let checked = 0;
    let withExtra = 0;
    for (let i = 0; i < 600; i++) {
      const result = libraryQuerySchema.safeParse(randomQuery(random));
      if (!result.success) continue;
      const original = result.data;
      const back = roundTrip(original);
      const expected = original;
      if (sameQuery(original, EMPTY_QUERY)) {
        expect(back).toEqual(EMPTY_QUERY);
      } else {
        expect(back, JSON.stringify(original)).toEqual(expected);
      }
      checked++;
      if (original.extra !== null) withExtra++;
    }
    expect(checked).toBeGreaterThan(150);
    expect(withExtra).toBeGreaterThan(60);
  });

  it("ナビゲーション URL 全体（group・work と一緒）でも往復する", () => {
    const random = rng(7);
    for (let i = 0; i < 100; i++) {
      const result = libraryQuerySchema.safeParse(randomQuery(random));
      if (!result.success || sameQuery(result.data, EMPTY_QUERY)) continue;
      const state: NavigationUrlState = {
        mode: "library",
        library: {
          folderId: "by-tag",
          group: randomText(random),
          query: result.data,
          selectedWorkId: "RJ01234567",
        },
      };
      expect(parseNavigationUrl(serializeNavigationUrl(state)).state).toEqual(state);
    }
  });
});

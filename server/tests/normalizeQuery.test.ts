import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY_QUERY,
  extraViolation,
  libraryQuerySchema,
  normalizeQuery,
  QueryNormalizationError,
  tryNormalizeQuery,
  normalizeTree,
  QUERY_FIELD_NAMES,
  QUERY_FIELDS,
  sameQuery,
  queryToCondition,
  type Condition,
  type LibraryQuery,
  type NormalizedTag,
  type QueryFieldDef,
} from "@mimimilli/shared";
import { createMatcher } from "../src/core/condition.ts";
import { and, not, or, tag, under } from "./helpers/conditionTree.ts";
import { makeWorkSummary } from "./helpers/workTestUtils.ts";
import { nts } from "./helpers/tag.ts";
import { randomTree, rng } from "@mimimilli/shared/testing";

const parse = (query: unknown) => libraryQuerySchema.safeParse(query);
const accepted = (overrides: object): LibraryQuery => {
  const result = parse({ ...EMPTY_QUERY, ...overrides });
  assert.ok(result.success, JSON.stringify(result.error?.issues));
  return result.data;
};
const rejected = (overrides: object) =>
  assert.equal(parse({ ...EMPTY_QUERY, ...overrides }).success, false, JSON.stringify(overrides));

const text = (q: string): Condition => ({ type: "text", q });
const bookmarked: Condition = { type: "bookmarked" };
const hasError: Condition = { type: "hasError" };
const played: Condition = { type: "played" };
const added = (op: "within" | "before", days: number): Condition => ({ type: "added", op, days });
const duration = (op: "gte" | "lte", sec: number): Condition => ({ type: "duration", op, sec });
const term = (t: string, exclude = false) => ({ text: t, exclude });
const tagTerm = (name: string) => ({ kind: "tag" as const, tag: name as NormalizedTag });

function assertFixedPoint(query: LibraryQuery) {
  assert.deepEqual(normalizeQuery(query), query);
  assert.deepEqual(libraryQuerySchema.parse(query), query);
}

// ── extra の検証 ────────────────────────────────────────────

const nest = (depth: number): Condition => {
  let node: Condition = tag("a");
  for (let i = 0; i < depth; i++)
    node = i % 2 === 0 ? or(node, tag(`b${i}`)) : and(node, tag(`c${i}`));
  return node;
};

test("extra の上限: 深さ7段・子101・述語201・節401・空の or・入れ子の空の and は 400、根の空の and は null", () => {
  accepted({ extra: nest(6) });
  rejected({ extra: nest(7) });
  rejected({ extra: not(not(not(not(not(not(not(tag("a")))))))) });
  accepted({ extra: or(...Array.from({ length: 100 }, (_, i) => tag(`t${i}`))) });
  rejected({ extra: or(...Array.from({ length: 101 }, (_, i) => tag(`t${i}`))) });
  const hundred = (name: string) =>
    or(...Array.from({ length: 100 }, (_, i) => tag(`${name}${i}`)));
  accepted({ extra: and(hundred("a"), hundred("b")) });
  rejected({ extra: and(hundred("a"), hundred("b"), or(tag("c"), tag("d"))) });
  const group49 = (name: string) =>
    or(...Array.from({ length: 49 }, (_, i) => not(tag(`${name}${i}`))));
  const groups = [group49("a"), group49("b"), group49("c"), group49("d")];
  accepted({ extra: and(...groups, not(tag("e")), tag("f")) });
  rejected({ extra: and(...groups, not(tag("e")), not(tag("f"))) });
  rejected({ extra: or() });
  rejected({ extra: and(or(tag("a"), tag("b")), and()) });
  rejected({ extra: not(or()) });
  assert.equal(accepted({ extra: and() }).extra, null);
});

test("extra の述語の値は欄と同じ範囲で検証する。text の引用符は 400 にしない", () => {
  rejected({ extra: { type: "added", op: "within", days: 0 } });
  rejected({ extra: { type: "added", op: "within", days: 36501 } });
  rejected({ extra: { type: "addedYear", year: "1969" } });
  rejected({ extra: { type: "addedRange", from: "2023-02-29" } });
  rejected({ extra: duration("lte", 360001) });
  rejected({ extra: duration("lte", 1.5) });
  rejected({ extra: tag("cv/*") });
  rejected({ extra: { type: "withinDays", days: 1 } });
  rejected({ extra: { type: "bookmarked", extraKey: 1 } as never });
  rejected({ extra: { type: "duration", op: "lte", sec: 60, min: 1 } as never });
  rejected({ extra: not({ type: "tag", tag: "a", exact: true } as never) });
  accepted({ extra: duration("lte", 360000) });
  assert.deepEqual(accepted({ extra: or(text('a"b'), tag("x")) }).extra, or(text('a"b'), tag("x")));
});

// ── 木の正規化 ───────────────────────────────────────────────

test("normalizeTree: not(not)・平らにする・重複・子が1つなら畳む", () => {
  const a = tag("a");
  const b = tag("b");
  assert.deepEqual(normalizeTree(or(a, a)), a);
  assert.deepEqual(normalizeTree(and(and(a, b), a)), and(a, b));
  assert.deepEqual(normalizeTree(not(and(not(a)))), a);
  assert.deepEqual(normalizeTree(not(not(or(a, b)))), or(a, b));
  assert.deepEqual(normalizeTree(or(or(a, b), and(a))), or(a, b));
  assert.deepEqual(normalizeTree(and(or(and(a)), b)), and(a, b));
  assert.deepEqual(normalizeTree(or(and(a, b), and(a, b))), and(a, b));
});

// ── 欄へ寄せる ───────────────────────────────────────────────

test("QUERY_FIELDS の absorb は、toConditions の出力を渡すと元の欄に戻る", () => {
  const samples: LibraryQuery[] = [
    accepted({ keyword: [term("a"), term("b c", true)] }),
    accepted({
      tags: { all: [tagTerm("a"), { kind: "under", path: "cv" }], none: [tagTerm("b")] },
    }),
    accepted({ added: { kind: "within", days: 7 } }),
    accepted({ added: { kind: "before", days: 30 } }),
    accepted({ added: { kind: "year", year: "2024" } }),
    accepted({ added: { kind: "range", from: "2024-01-01", to: null } }),
    accepted({ lastPlayed: { kind: "exists" } }),
    accepted({ lastPlayed: { kind: "missing" } }),
    accepted({ lastPlayed: { kind: "within", days: 1 } }),
    accepted({ lastPlayed: { kind: "range", from: null, to: "2024-12-31" } }),
    accepted({ duration: { minMin: 20, maxMin: 60 } }),
    accepted({ duration: { minMin: null, maxMin: 0 } }),
    accepted({ bookmarked: true }),
    accepted({ bookmarked: false }),
    accepted({ error: true }),
    accepted({ error: false }),
  ];
  for (const sample of samples) {
    for (const field of QUERY_FIELD_NAMES) {
      const def = QUERY_FIELDS[field] as QueryFieldDef<unknown>;
      let rebuilt: LibraryQuery = EMPTY_QUERY;
      for (const condition of def.toConditions(sample[field])) {
        const absorbed = def.absorb(rebuilt, condition);
        assert.notEqual(absorbed, null, `${field}: ${JSON.stringify(condition)}`);
        assert.notEqual(absorbed, "same");
        rebuilt = absorbed as LibraryQuery;
      }
      assert.ok(
        def.same(rebuilt[field], sample[field]),
        `${field}: ${JSON.stringify(sample[field])}`,
      );
    }
  }
  assert.equal((QUERY_FIELDS.extra as QueryFieldDef<unknown>).absorb(EMPTY_QUERY, tag("a")), null);
});

test("欄へ寄せる規則: 寄せる・捨てる・残す", () => {
  const norm = (overrides: object) => accepted(overrides);
  // 例: 癒しは tags.all に入り、OR の部分だけが残る
  const cure = norm({ extra: and(tag("癒し"), or(tag("添い寝"), tag("睡眠導入"))) });
  assert.deepEqual(cure.tags.all, [tagTerm("癒し")]);
  assert.deepEqual(cure.extra, or(tag("添い寝"), tag("睡眠導入")));

  // キーワード
  assert.deepEqual(norm({ extra: and(text("a"), not(text("b"))) }).keyword, [
    term("a"),
    term("b", true),
  ]);
  const ten = Array.from({ length: 10 }, (_, i) => term(`w${i}`));
  assert.deepEqual(norm({ keyword: ten, extra: text("w10") }).extra, text("w10"));
  assert.deepEqual(norm({ keyword: [term("雨")], extra: not(text("雨")) }).extra, not(text("雨")));
  assert.deepEqual(norm({ extra: text('a"b') }).extra, text('a"b'));
  const sameWord = norm({ keyword: [term("ASMR")], extra: text("asmr") });
  assert.equal(sameWord.extra, null);
  assert.deepEqual(sameWord.keyword, [term("ASMR")]);

  // タグ
  assert.deepEqual(
    norm({ extra: and(tag("a"), under("cv"), not(tag("b")), not(under("x"))) }).tags,
    {
      all: [tagTerm("a"), { kind: "under", path: "cv" }],
      none: [tagTerm("b"), { kind: "under", path: "x" }],
    },
  );
  assert.deepEqual(
    norm({ tags: { all: [tagTerm("a")], none: [] }, extra: not(tag("a")) }).extra,
    not(tag("a")),
  );
  const eighty = Array.from({ length: 80 }, (_, i) => tagTerm(`t${i}`));
  assert.deepEqual(norm({ tags: { all: eighty, none: [] }, extra: tag("t80") }).extra, tag("t80"));
  assert.equal(norm({ tags: { all: [tagTerm("a")], none: [] }, extra: tag("a") }).extra, null);

  // 追加日・最終再生
  assert.deepEqual(
    norm({ extra: and({ type: "addedYear", year: "2024" }, { type: "addedYear", year: "2025" }) })
      .added,
    {
      kind: "year",
      year: "2024",
    },
  );
  assert.deepEqual(
    norm({ extra: and({ type: "addedYear", year: "2024" }, { type: "addedYear", year: "2025" }) })
      .extra,
    { type: "addedYear", year: "2025" },
  );
  assert.deepEqual(
    norm({ added: { kind: "within", days: 7 }, extra: added("within", 30) }).extra,
    added("within", 30),
  );
  assert.equal(norm({ added: { kind: "within", days: 7 }, extra: added("within", 7) }).extra, null);
  assert.deepEqual(norm({ extra: not(added("within", 7)) }).extra, not(added("within", 7)));
  assert.deepEqual(norm({ extra: not({ type: "addedYear", year: "2024" }) }).added, null);
  assert.deepEqual(norm({ extra: not(played) }).lastPlayed, { kind: "missing" });
  assert.deepEqual(norm({ extra: played }).lastPlayed, { kind: "exists" });
  assert.deepEqual(norm({ lastPlayed: { kind: "exists" }, extra: not(played) }).extra, not(played));
  assert.deepEqual(
    norm({ extra: not({ type: "played", op: "within", days: 7 }) }).extra,
    not({ type: "played", op: "within", days: 7 }),
  );

  // 長さ
  assert.deepEqual(norm({ extra: and(duration("gte", 1200), duration("lte", 3600)) }).duration, {
    minMin: 20,
    maxMin: 60,
  });
  assert.deepEqual(norm({ extra: duration("lte", 90) }).extra, duration("lte", 90));
  assert.deepEqual(norm({ extra: duration("gte", 0) }).extra, duration("gte", 0));
  assert.deepEqual(
    norm({ duration: { minMin: 20, maxMin: null }, extra: duration("gte", 1800) }).extra,
    duration("gte", 1800),
  );
  assert.equal(
    norm({ duration: { minMin: 20, maxMin: null }, extra: duration("gte", 1200) }).extra,
    null,
  );
  assert.deepEqual(
    norm({ duration: { minMin: 30, maxMin: null }, extra: duration("lte", 600) }).extra,
    duration("lte", 600),
  );

  // あり・なし
  assert.equal(norm({ extra: bookmarked }).bookmarked, true);
  assert.equal(norm({ extra: not(hasError) }).error, false);
  assert.deepEqual(norm({ bookmarked: true, extra: not(bookmarked) }).extra, not(bookmarked));
  assert.equal(norm({ bookmarked: true, extra: bookmarked }).extra, null);

  // or・and を含む項は寄せない
  assert.deepEqual(norm({ extra: or(bookmarked, hasError) }).extra, or(bookmarked, hasError));
});

// ── 不動点 ───────────────────────────────────────────────────

test("normalizeQuery は不動点: 決め打ちの例", () => {
  const cases: object[] = [
    { extra: or(tag("a"), tag("a")) },
    { extra: and(and(tag("a"), or(tag("b"), tag("c"))), tag("a")) },
    { extra: not(and(not(or(tag("a"), tag("b"))))) },
    { tags: { all: [tagTerm("a")], none: [] }, extra: and(not(tag("a")), or(tag("x"), tag("y"))) },
    {
      keyword: Array.from({ length: 10 }, (_, i) => term(`w${i}`)),
      extra: and(text("w10"), or(text("x"), tag("y"))),
    },
    {
      tags: { all: Array.from({ length: 80 }, (_, i) => tagTerm(`t${i}`)), none: [] },
      extra: and(tag("t80"), not(tag("t81"))),
    },
    { added: { kind: "within", days: 7 }, extra: and(added("before", 30), added("within", 7)) },
    { extra: and({ type: "addedYear", year: "2024" }, { type: "addedYear", year: "2025" }) },
  ];
  for (const overrides of cases) assertFixedPoint(accepted(overrides));
  assert.throws(() =>
    normalizeQuery({ ...EMPTY_QUERY, tags: { all: [], none: [], any: [] } } as never),
  );
});

function randomFields(random: () => number): Partial<LibraryQuery> {
  const fields: Partial<LibraryQuery> = {};
  if (random() < 0.3) fields.keyword = [term(random() < 0.5 ? "雨" : "ねこ", random() < 0.3)];
  if (random() < 0.4) {
    fields.tags = {
      all: random() < 0.5 ? [tagTerm("a")] : [],
      none: random() < 0.4 ? [tagTerm("b")] : [],
    };
  }
  if (random() < 0.3) fields.added = { kind: "within", days: 30 };
  if (random() < 0.3) fields.lastPlayed = random() < 0.5 ? { kind: "exists" } : { kind: "missing" };
  if (random() < 0.3) fields.duration = { minMin: 10, maxMin: random() < 0.5 ? 60 : null };
  if (random() < 0.3) fields.bookmarked = random() < 0.5;
  if (random() < 0.2) fields.error = random() < 0.5;
  return fields;
}

const works = Array.from({ length: 48 }, (_, i) =>
  makeWorkSummary({
    id: `w${i}`,
    title: i % 3 === 0 ? "雨の音 a b" : i % 3 === 1 ? "ねこ" : "その他",
    tags: nts([
      ...(i % 2 ? ["a"] : []),
      ...(i % 3 ? ["b"] : []),
      ...(i % 5 ? [] : ["c", "cv/x"]),
      ...(i % 7 ? [] : ["x/y/z"]),
    ]),
    bookmarked: i % 4 === 0,
    status: i % 11 === 0 ? "error" : "ok",
    totalDurationSec: [null, 60, 90, 600, 1800, 3600][i % 6]!,
    addedAt: [`2025-0${(i % 9) + 1}-15T00:00:00.000Z`, "2026-03-01T00:00:00.000Z"][i % 2]!,
    lastPlayedAt: i % 3 === 0 ? null : `2026-0${(i % 5) + 1}-10T00:00:00.000Z`,
  }),
);
const ctx = { now: Date.parse("2026-06-15T12:00:00.000Z"), timeZone: "UTC" };
const matchingIds = (condition: Condition): string[] =>
  works.filter(createMatcher(condition, ctx)).map((work) => work.id);

test("ランダムな木と欄の検索条件: 不動点で、正規化の前後で作品の集合が変わらない", () => {
  const random = rng(20261207);
  let absorbedSomething = 0;
  for (let round = 0; round < 1500; round++) {
    const fields = randomFields(random);
    const extra = randomTree(random, 1 + Math.floor(random() * 5));
    const raw = { ...EMPTY_QUERY, ...fields, extra };
    const result = parse(raw);
    if (!result.success) continue;
    const query = result.data;
    assertFixedPoint(query);
    const before = and(queryToCondition({ ...EMPTY_QUERY, ...fields }), extra);
    assert.deepEqual(
      matchingIds(queryToCondition(query)),
      matchingIds(before),
      JSON.stringify(raw),
    );
    if (JSON.stringify(query.extra) !== JSON.stringify(normalizeTree(extra))) absorbedSomething++;
  }
  assert.ok(absorbedSomething > 100, `寄せた例が少ない: ${absorbedSomething}`);
});

// ── 子の上限の境（正規化したあとの and・or の子は100まで） ──────────────

test("正規化したあとの and・or の子が100を超えたら 400（スキーマ）・例外（normalizeQuery）。並びで正規形が変わらない", () => {
  const groupOf = (kind: "within" | "before", count: number) =>
    and(...Array.from({ length: count }, (_, i) => not(added(kind, i + 1))));
  const x51 = groupOf("within", 51);
  const y51 = groupOf("before", 51);
  rejected({ extra: and(x51, y51) });
  rejected({ extra: and(y51, x51) });
  assert.throws(() => normalizeQuery({ ...EMPTY_QUERY, extra: and(x51, y51) }));
  const x40 = groupOf("within", 40);
  const y40 = groupOf("before", 40);
  const forward = accepted({ extra: and(x40, y40) });
  const backward = accepted({ extra: and(y40, x40) });
  assert.ok(sameQuery(forward, backward));
  assert.ok(forward.extra?.type === "and" && forward.extra.children.length === 80);
  assertFixedPoint(forward);
  // 欄へ寄せて子が100以下に減るなら通る
  const tags = Array.from({ length: 60 }, (_, i) => not(tag(`t${i}`)));
  const accepted2 = accepted({ extra: and(and(...tags), x51) });
  assert.equal(accepted2.tags.none.length, 60);
  assertFixedPoint(accepted2);
});

test("子が非常に多い and は、全部の子を積む前に節の上限で弾く", () => {
  const huge = { type: "and", children: Array.from({ length: 100_000 }, () => tag("a")) };
  const violation = extraViolation(huge);

  assert.equal(violation, "条件式は400個までです");
  rejected({ extra: huge });
});

test("子の上限は欄へ寄せたあとの木に当てる。子が100個の extra に、欄へ入る述語を足しても通り、入らない述語を足すと失敗する", () => {
  const groups = Array.from({ length: 100 }, (_, i) => not(added("within", i + 1)));
  const year: Condition = { type: "addedYear", year: "2024" };

  // 追加日が空なら addedYear は欄へ入り、extra の子は100個のまま
  const folded = accepted({ extra: and(...groups, year) });
  assert.deepEqual(folded.added, { kind: "year", year: "2024" });
  assert.ok(folded.extra?.type === "and" && folded.extra.children.length === 100);
  assertFixedPoint(folded);
  assert.ok(tryNormalizeQuery({ ...EMPTY_QUERY, extra: and(...groups, year) }).ok);

  // 追加日が埋まっていると addedYear は extra に残り、101個で失敗する
  rejected({ added: { kind: "within", days: 30 }, extra: and(...groups, year) });
  assert.equal(
    tryNormalizeQuery({
      ...EMPTY_QUERY,
      added: { kind: "within", days: 30 },
      extra: and(...groups, year),
    }).ok,
    false,
  );
  // 欄に入らない述語を足しても同じ
  rejected({ extra: and(...groups, not(added("within", 101))) });
});

test("子が40〜60個の and・or を含む木: 100の境の前後で、不動点・意味の同一・上限の判定がそろう", () => {
  const random = rng(77);
  let over = 0;
  let under = 0;
  for (let round = 0; round < 120; round++) {
    const rootType = random() < 0.5 ? "and" : "or";
    const groups = [0, 1].map((side) => {
      const count = 40 + Math.floor(random() * 21);
      const children = Array.from({ length: count }, (_, i) =>
        not(side === 0 ? added("within", i + 1) : added("before", i + 1)),
      );
      const type = random() < 0.8 ? rootType : rootType === "and" ? "or" : "and";
      return type === "and" ? and(...children) : or(...children);
    });
    const extra = rootType === "and" ? and(groups[0]!, groups[1]!) : or(groups[0]!, groups[1]!);
    const raw = { ...EMPTY_QUERY, extra };
    const flatSize =
      (groups[0]!.type === extra.type
        ? (groups[0] as { children: Condition[] }).children.length
        : 1) +
      (groups[1]!.type === extra.type
        ? (groups[1] as { children: Condition[] }).children.length
        : 1);
    const result = parse(raw);
    if (flatSize > 100) {
      over++;
      assert.equal(result.success, false);
      assert.throws(() => normalizeQuery(raw));
      continue;
    }
    under++;
    assert.ok(result.success, JSON.stringify(result.error?.issues));
    assertFixedPoint(result.data);
    assert.deepEqual(matchingIds(queryToCondition(result.data)), matchingIds(extra));
  }
  assert.ok(over > 10 && under > 10, `境の前後の例が少ない: ${over} / ${under}`);
});

test("extra の述語: text は trim して空を弾き、日数と日付の範囲を欄と同じ規則で検証する", () => {
  rejected({ extra: or(text("  "), tag("a")) });
  assert.deepEqual(accepted({ extra: or(text(" 雨 "), tag("a")) }).extra, or(text("雨"), tag("a")));
  for (const type of ["added", "played"] as const) {
    const days = (n: number) => ({
      extra: or({ type, op: "within", days: n } as Condition, tag("a")),
    });
    accepted(days(36500));
    rejected(days(36501));
    rejected(days(0));
  }
  const range = (type: string, value: object) => ({
    extra: or({ type, ...value } as Condition, tag("a")),
  });
  for (const type of ["addedRange", "playedRange"]) {
    accepted(range(type, { from: "2024-02-29" }));
    accepted(range(type, { to: "9998-12-31" }));
    rejected(range(type, {}));
    rejected(range(type, { from: "2024-01-02", to: "2024-01-01" }));
    rejected(range(type, { from: "2023-02-29" }));
    rejected(range(type, { to: "1969-12-31" }));
  }
});

test("normalizeQuery の失敗は QueryNormalizationError にそろい、tryNormalizeQuery は結果で返す", () => {
  const overLimit = {
    ...EMPTY_QUERY,
    tags: { all: Array.from({ length: 81 }, (_, i) => tagTerm(`t${i}`)), none: [] },
  };
  const conflict = {
    ...EMPTY_QUERY,
    tags: { all: [tagTerm("a")], none: [tagTerm("a")] },
  };
  const tooManyWords = {
    ...EMPTY_QUERY,
    keyword: Array.from({ length: 11 }, (_, i) => term(`w${i}`)),
  };
  for (const bad of [overLimit, conflict, tooManyWords]) {
    assert.throws(() => normalizeQuery(bad), QueryNormalizationError);
    const result = tryNormalizeQuery(bad);
    assert.equal(result.ok, false);
    assert.ok(!result.ok && result.message.length > 0 && result.issues.length > 0);
  }
  const groupOf = (name: string, op: "within" | "before") =>
    and(
      ...Array.from({ length: 51 }, (_, i) => not({ type: "added", op, days: i + 1 })),
      tag(name),
    );
  assert.throws(
    () =>
      normalizeQuery({
        ...EMPTY_QUERY,
        extra: and(groupOf("a", "within"), groupOf("b", "before")),
      }),
    QueryNormalizationError,
  );
  const ok = tryNormalizeQuery({ ...EMPTY_QUERY, bookmarked: true });
  assert.ok(ok.ok && ok.query.bookmarked === true);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  conditionSchema,
  EMPTY_QUERY,
  definitionOf,
  isBookmarkedOnly,
  isHasErrorOnly,
  showsCount,
  singleTagOf,
  smartFolderGroupsRequestSchema,
  smartFolderSchema,
  smartFolderWorksRequestSchema,
  smartFolderCreateSchema,
  smartFolderPatchSchema,
  smartFolderViolation,
  SMART_FOLDER_TEMPLATES,
  type Condition,
} from "@mimimilli/shared";
import { and, not, or, tag, under, underRaw } from "./helpers/conditionTree.ts";

function accepted(input: unknown): Condition {
  const parsed = conditionSchema.safeParse(input);
  assert.ok(parsed.success, JSON.stringify(parsed.error?.issues));
  return parsed.data;
}

test("保存できる形: 述語・not(述語)・述語だけの or・not(or) を通す", () => {
  const input = and(
    tag("a"),
    not(tag("b")),
    or(tag("c"), under("cv")),
    not(or(tag("d"), tag("e"))),
  );
  assert.deepEqual(accepted(input), input);
  assert.deepEqual(accepted(and()), and());
});

test("保存できる形でないものを弾く", () => {
  for (const bad of [
    tag("a"),
    or(tag("a")),
    and(or()),
    and(not(or())),
    and(and(tag("a"))),
    and(not(not(tag("a")))),
    and(or(or(tag("a"), tag("b")))),
    and(or(not(tag("a")), tag("b"))),
    and({ type: "duration", op: "gte", sec: -1 }),
    and({ type: "addedYear", year: "25" }),
  ]) {
    assert.equal(conditionSchema.safeParse(bad).success, false, JSON.stringify(bad));
  }
});

test("子は100個まで", () => {
  const tags = Array.from({ length: 101 }, (_, i) => tag(`t/${i}`));
  assert.ok(conditionSchema.safeParse(and(...tags.slice(0, 100))).success);
  for (const bad of [and(...tags), and(or(...tags)), and(not(or(...tags)))]) {
    assert.equal(conditionSchema.safeParse(bad).success, false, JSON.stringify(bad).slice(0, 80));
  }
});

test("正規化: ルートの and は畳まず、子1つの or を畳む", () => {
  assert.deepEqual(accepted(and(tag("a"))), and(tag("a")));
  assert.deepEqual(accepted(and(or(tag("a")))), and(tag("a")));
  assert.deepEqual(accepted(and(not(or(tag("a"))))), and(not(tag("a"))));
});

test("正規化: キー順を無視した構造一致で同じ親の重複を落とす", () => {
  const dup = accepted(
    and(
      { type: "duration", op: "gte", sec: 60 },
      { sec: 60, op: "gte", type: "duration" } as Condition,
      or(tag("a"), tag("b")),
      or(tag("a"), tag("b")),
    ),
  );
  assert.deepEqual(dup, and({ type: "duration", op: "gte", sec: 60 }, or(tag("a"), tag("b"))));
  assert.deepEqual(accepted(and(or(tag("a"), tag("a")))), and(tag("a")));
  assert.deepEqual(accepted(and(tag("a"), not(tag("a")))), and(tag("a"), not(tag("a"))));
});

test("正規化: タグは prefix を小文字化し trim する。tagUnder は最初の段だけ小文字化し後ろの段の末尾の空白を残す", () => {
  assert.deepEqual(
    accepted(and(tag(" CV/ 水瀬 "), underRaw(" CV / Aa "))),
    and(tag("cv/水瀬"), under("cv/Aa ")),
  );
  assert.equal(conditionSchema.safeParse(and(underRaw("cv/*"))).success, false);
  assert.equal(conditionSchema.safeParse(and(tag("@year/2025"))).success, false);
});

test("条件の形の判定", () => {
  assert.ok(isBookmarkedOnly(and({ type: "bookmarked" })));
  assert.ok(!isBookmarkedOnly(and({ type: "bookmarked" }, tag("a"))));
  assert.ok(!isBookmarkedOnly(and(not({ type: "bookmarked" }))));
  assert.ok(isHasErrorOnly(and({ type: "hasError" })));
  assert.ok(!isHasErrorOnly(and()));
  assert.ok(!isHasErrorOnly({ type: "hasError" }));
  assert.equal(singleTagOf(and(tag("耳かき"))), "耳かき");
  assert.equal(singleTagOf(accepted(and(or(tag("耳かき"))))), "耳かき");
  assert.equal(singleTagOf(and(not(tag("耳かき")))), null);
  assert.equal(singleTagOf(and(tag("a"), tag("b"))), null);
  assert.equal(singleTagOf(and(or(tag("a"), tag("b")))), null);
  assert.equal(singleTagOf(and(tag("a"), { type: "bookmarked" })), null);
  assert.equal(singleTagOf(and()), null);
});

test("件数: 条件が空・グループ分けありは出さない", () => {
  const shown = SMART_FOLDER_TEMPLATES.filter(showsCount).map((t) => t.id);
  assert.deepEqual(shown, ["recent", "added", "fav", "error"]);
  assert.ok(!showsCount({ query: { ...EMPTY_QUERY, error: true }, groupBy: { kind: "tag" } }));
});

test("既定テンプレート: 13本・初回11本・固定IDで、条件は保存できる形", () => {
  assert.equal(SMART_FOLDER_TEMPLATES.length, 13);
  assert.equal(SMART_FOLDER_TEMPLATES.filter((t) => t.seeded).length, 11);
  assert.equal(new Set(SMART_FOLDER_TEMPLATES.map((t) => t.id)).size, 13);
  assert.deepEqual(
    SMART_FOLDER_TEMPLATES.filter((t) => !t.seeded).map((t) => t.id),
    ["by-series", "by-rating"],
  );
  for (const t of SMART_FOLDER_TEMPLATES) {
    const parsed = smartFolderCreateSchema.safeParse({ ...definitionOf(t), id: t.id });
    assert.ok(parsed.success, t.id);
    assert.deepEqual(parsed.data.query, t.query);
    assert.equal(smartFolderViolation({ ...parsed.data, id: t.id }), null, t.id);
  }
  const all = SMART_FOLDER_TEMPLATES[0]!;
  assert.deepEqual([all.id, all.sort, all.groupBy], ["all", null, null]);
});

test("既定テンプレートの値の並び: 追加年別は名前の降順、ほかのグループ分けは件数の多い順、シリーズ別の作品はタイトル順", () => {
  const byId = (id: string) => SMART_FOLDER_TEMPLATES.find((t) => t.id === id)!;
  for (const t of SMART_FOLDER_TEMPLATES) {
    const expected = t.groupBy === null ? null : t.id === "by-year" ? "name-desc" : "count-desc";
    assert.equal(t.groupSort, expected, t.id);
  }
  assert.deepEqual(byId("by-series").sort, { id: "title-asc", fixed: false });
  assert.equal(byId("by-cv").sort, null);
});

test("作品一覧の要求: sort 必須、random は seed 必須、契約にないキーは受け付けない", () => {
  const ok = smartFolderWorksRequestSchema.safeParse({ sort: "title-asc", tags: [] });
  assert.ok(ok.success);
  assert.equal(smartFolderWorksRequestSchema.safeParse({ tags: [] }).success, false);
  assert.equal(
    smartFolderWorksRequestSchema.safeParse({ sort: "random", tags: [] }).success,
    false,
  );
  assert.ok(
    smartFolderWorksRequestSchema.safeParse({ sort: "random", seed: "1", tags: [] }).success,
  );
  for (const tagMode of ["OR", "AND"]) {
    assert.equal(
      smartFolderWorksRequestSchema.safeParse({ sort: "added-desc", tags: [], tagMode }).success,
      false,
    );
  }
  assert.equal(
    smartFolderGroupsRequestSchema.safeParse({
      groupBy: { kind: "tag" },
      tags: [],
      tagMode: "OR",
    }).success,
    false,
  );
});

test("知らないキーを弾く", () => {
  const unknownKeys = [
    and({ type: "played", withinDay: 7 } as unknown as Condition),
    and({ type: "tag", tag: "a", negate: true } as unknown as Condition),
    { type: "and", children: [], extra: 1 },
  ];
  for (const bad of unknownKeys) {
    assert.equal(conditionSchema.safeParse(bad).success, false, JSON.stringify(bad));
  }
});

test("text は trim し、空は弾き、trim 後で重複を落とす", () => {
  assert.equal(conditionSchema.safeParse(and({ type: "text", q: "  " })).success, false);
  assert.deepEqual(
    accepted(and({ type: "text", q: " 雨 " }, { type: "text", q: "雨" })),
    and({ type: "text", q: "雨" }),
  );
});

test("作成の id は小文字・数字・ハイフンの64文字までで、省ける", () => {
  const base = { name: "x", query: EMPTY_QUERY, sort: null, groupBy: null, groupSort: null };
  const ok = (id: string) => smartFolderCreateSchema.safeParse({ ...base, id }).success;
  assert.ok(smartFolderCreateSchema.safeParse(base).success);
  assert.ok(ok("sf-123e4567-e89b-42d3-a456-426614174000"));
  assert.ok(ok("by-cv"));
  assert.ok(ok("a".repeat(64)));
  assert.ok(!ok("a".repeat(65)));
  assert.ok(!ok(""));
  for (const bad of ["Upper", "a/b", "全角", "sf_underscore"]) assert.ok(!ok(bad), bad);
});

test("作成は5列がそろい、値が不正なら受け付けない", () => {
  const base = { name: "x", query: EMPTY_QUERY, sort: null, groupBy: null, groupSort: null };
  const ok = (patch: object) => smartFolderCreateSchema.safeParse({ ...base, ...patch }).success;
  assert.ok(ok({}));
  assert.ok(ok({ position: 0 }));
  assert.ok(!ok({ position: -1 }));
  assert.ok(!ok({ name: " " }));
  assert.ok(!ok({ sort: "x" }));
  assert.ok(ok({ sort: { id: "random", fixed: true } }));
  assert.ok(!ok({ sort: { id: "random" } }));
  assert.ok(!ok({ sort: { id: null, fixed: true } }));
  assert.ok(!ok({ groupBy: { kind: "tag" }, groupSort: "nope" }));
  assert.ok(!ok({ groupBy: { kind: "tag" }, groupSort: "random" }));
  assert.ok(!ok({ query: null }));
  assert.ok(!ok({ query: { type: "nope" } }));
  assert.ok(!ok({ query: { ...EMPTY_QUERY, tags: { all: [], none: [], any: [] } } }));
  for (const key of Object.keys(base)) {
    const { [key]: _omitted, ...rest } = base as Record<string, unknown>;
    assert.ok(!smartFolderCreateSchema.safeParse(rest).success, key);
  }
});

test("作成・更新のどちらも name の前後の空白を落とす", () => {
  const base = { name: " a ", query: EMPTY_QUERY, sort: null, groupBy: null, groupSort: null };
  const created = smartFolderCreateSchema.parse(base);
  assert.equal(created.name, "a");
  assert.equal(smartFolderPatchSchema.parse({ name: " a " }).name, "a");
});

test("更新は1列以上を持ち、未知のキーを受け付けない", () => {
  assert.ok(!smartFolderPatchSchema.safeParse({}).success);
  assert.ok(smartFolderPatchSchema.safeParse({ sort: null }).success);
  for (const bad of [{ sort: null, position: 1 }, { id: "other" }, { sort: "x" }, { name: " " }]) {
    assert.ok(!smartFolderPatchSchema.safeParse(bad).success, JSON.stringify(bad));
  }
  assert.ok(!smartFolderPatchSchema.safeParse({ query: { type: "nope" } }).success);
});

test("一覧の1行は query が null だと読めない", () => {
  const row = {
    id: "sf-x",
    name: "n",
    query: null,
    sort: null,
    groupBy: null,
    groupSort: null,
    position: 0,
    createdAt: "t",
  };
  assert.equal(smartFolderSchema.safeParse(row).success, false);
  assert.ok(smartFolderSchema.safeParse({ ...row, query: EMPTY_QUERY }).success);
});

test("日数は 36500 日まで", () => {
  for (const type of ["added", "played"] as const) {
    const days = (n: number) => and({ type, op: "within", days: n } as Condition);
    assert.ok(conditionSchema.safeParse(days(36500)).success);
    assert.ok(!conditionSchema.safeParse(days(36501)).success);
    assert.ok(!conditionSchema.safeParse(days(1e9)).success);
  }
});

test("日付の範囲は片方だけを通し、両方空・逆順・実在しない日付・範囲外の年を弾く", () => {
  for (const type of ["addedRange", "playedRange"]) {
    const ok = (range: object) => conditionSchema.safeParse(and({ type, ...range } as Condition));
    assert.ok(ok({ from: "2024-02-29" }).success);
    assert.ok(ok({ to: "9998-12-31" }).success);
    assert.ok(ok({ from: "2024-01-01", to: "2024-01-01" }).success);
    assert.ok(!ok({}).success);
    assert.ok(!ok({ from: "2024-01-02", to: "2024-01-01" }).success);
    assert.ok(!ok({ from: "2023-02-29" }).success);
    assert.ok(!ok({ to: "1969-12-31" }).success);
    assert.ok(!ok({ from: "2024-1-1" }).success);
  }
});

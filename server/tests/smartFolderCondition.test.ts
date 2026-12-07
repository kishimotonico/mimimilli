import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY_QUERY,
  definitionOf,
  showsCount,
  smartFolderSchema,
  smartFolderCreateSchema,
  smartFolderPatchSchema,
  smartFolderViolation,
  SMART_FOLDER_TEMPLATES,
} from "@mimimilli/shared";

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

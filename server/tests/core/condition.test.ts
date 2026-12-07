import assert from "node:assert/strict";
import { test } from "node:test";
import { HTTPException } from "hono/http-exception";
import {
  buildEffectiveCondition,
  conditionSchema,
  groupChipTag,
  groupPredicate,
  normalizeGroupValue,
  type Condition,
  type GroupBy,
  type WorkSummary,
} from "@mimimilli/shared";
import { createFixtureAdapter } from "../../src/adapters/fixture/index.ts";
import { createMatcher } from "../../src/core/condition.ts";
import {
  parseSmartFolderGroupsRequest,
  parseSmartFolderWorksRequest,
  queryFolderGroups,
  queryFolderWorks,
} from "../../src/routes/smartFolderQuery.ts";
import { nts, tf } from "../helpers/tag.ts";
import { folderFixtureWork, makeWorkSummary } from "../helpers/workTestUtils.ts";

const NOW = Date.parse("2026-06-15T12:00:00.000Z");

test("buildEffectiveCondition はフォルダー・グループの値・チップ・検索語を1本の and にし、@year を addedYear に写す", () => {
  const folder: Condition = { type: "and", children: [{ type: "bookmarked" }] };
  assert.deepEqual(
    buildEffectiveCondition({
      condition: folder,
      group: { by: { kind: "prefix", prefix: "cv" }, value: "水瀬" },
      tags: tf("asmr", "@year/2025"),
      q: "雨",
    }),
    {
      type: "and",
      children: [
        { type: "bookmarked" },
        { type: "tag", tag: "cv/水瀬" },
        { type: "tag", tag: "asmr" },
        { type: "addedYear", year: "2025" },
        { type: "text", q: "雨" },
      ],
    },
  );
  assert.deepEqual(
    buildEffectiveCondition({
      condition: { type: "and", children: [] },
      group: { by: { kind: "addedYear" }, value: "2024" },
    }),
    { type: "and", children: [{ type: "addedYear", year: "2024" }] },
  );
  assert.deepEqual(
    buildEffectiveCondition({
      condition: { type: "and", children: [] },
      group: { by: { kind: "tag" }, value: "cv/水瀬" },
    }),
    { type: "and", children: [{ type: "tag", tag: "cv/水瀬" }] },
  );
  assert.deepEqual(buildEffectiveCondition({ condition: folder }), folder);
});

test("buildEffectiveCondition は検索語を trim し、空なら text を足さない。保存できる形のままになる", () => {
  const base: Condition = { type: "and", children: [{ type: "bookmarked" }] };
  const trimmed = buildEffectiveCondition({ condition: base, q: "  雨音 \t" });
  assert.deepEqual(trimmed, {
    type: "and",
    children: [{ type: "bookmarked" }, { type: "text", q: "雨音" }],
  });
  assert.deepEqual(conditionSchema.parse(trimmed), trimmed);
  for (const q of ["", "   ", "\u3000 \n"]) {
    const effective = buildEffectiveCondition({ condition: base, q });
    assert.deepEqual(effective, base, JSON.stringify(q));
    assert.ok(conditionSchema.safeParse(effective).success);
  }
});

test("グループの値の検証・述語・チップは1か所の規則で決まる", () => {
  const cv: GroupBy = { kind: "prefix", prefix: "cv" };
  assert.equal(normalizeGroupValue(cv, " 水瀬 "), "水瀬");
  assert.equal(normalizeGroupValue(cv, "  "), null);
  assert.equal(normalizeGroupValue({ kind: "tag" }, "CV/水瀬"), "cv/水瀬");
  assert.equal(normalizeGroupValue({ kind: "tag" }, "@year/2025"), null);
  assert.equal(normalizeGroupValue({ kind: "addedYear" }, "2025"), "2025");
  for (const year of ["25", "20255", "２０２５", "abcd", ""]) {
    assert.equal(normalizeGroupValue({ kind: "addedYear" }, year), null, year);
  }
  assert.deepEqual(groupPredicate(cv, "水瀬"), { type: "tag", tag: "cv/水瀬" });
  assert.deepEqual(groupPredicate({ kind: "addedYear" }, "2025"), {
    type: "addedYear",
    year: "2025",
  });
  assert.equal(groupChipTag(cv, "水瀬"), "cv/水瀬");
  assert.equal(groupChipTag({ kind: "tag" }, "耳かき"), "耳かき");
  assert.equal(groupChipTag({ kind: "addedYear" }, "2025"), "@year/2025");
});

test("createMatcher は長さ不明・未再生・基準時刻ちょうどを意味表どおりに扱う", () => {
  const ctx = { now: NOW, timeZone: "UTC" };
  const matches = (condition: Condition, work: WorkSummary) => createMatcher(condition, ctx)(work);
  const unknown = makeWorkSummary({ totalDurationSec: null, lastPlayedAt: null });
  const edge = makeWorkSummary({
    totalDurationSec: 3600,
    lastPlayedAt: new Date(NOW - 7 * 86_400_000).toISOString(),
    addedAt: new Date(NOW - 30 * 86_400_000).toISOString(),
  });
  const lte: Condition = { type: "duration", op: "lte", sec: 3600 };
  assert.equal(matches(lte, unknown), false);
  assert.equal(matches({ type: "not", child: lte }, unknown), true);
  assert.equal(matches(lte, edge), true);
  assert.equal(matches({ type: "played" }, unknown), false);
  assert.equal(matches({ type: "played", op: "within", days: 7 }, edge), true);
  assert.equal(matches({ type: "played", op: "within", days: 7 }, unknown), false);
  assert.equal(matches({ type: "played", op: "before", days: 7 }, edge), false);
  assert.equal(matches({ type: "played", op: "before", days: 7 }, unknown), false);
  assert.equal(matches({ type: "added", op: "within", days: 30 }, edge), true);
  assert.equal(matches({ type: "added", op: "within", days: 29 }, edge), false);
  assert.equal(matches({ type: "added", op: "before", days: 29 }, edge), true);
  assert.equal(matches({ type: "or", children: [] }, edge), false);
  assert.equal(matches({ type: "and", children: [] }, edge), true);
});

function adapterWithWorks() {
  return createFixtureAdapter({
    works: [
      folderFixtureWork(
        makeWorkSummary({ id: "w1", title: "一", tags: nts(["cv/a"]), bookmarked: true }),
      ),
      folderFixtureWork(makeWorkSummary({ id: "w2", title: "二", tags: nts(["cv/b"]) })),
    ],
  });
}

test("要求の検証: 契約に合わない要求は 400 の HTTPException になる", () => {
  const status = (fn: () => unknown): number | undefined => {
    try {
      fn();
    } catch (error) {
      return error instanceof HTTPException ? error.status : undefined;
    }
    return undefined;
  };
  assert.equal(
    status(() => parseSmartFolderWorksRequest({ sort: "random", tags: [] })),
    400,
  );
  assert.equal(
    status(() => parseSmartFolderWorksRequest({ sort: "random", seed: "7", tags: [] })),
    undefined,
  );
  assert.equal(
    status(() =>
      parseSmartFolderGroupsRequest({ groupBy: "tag", groupSort: "count-desc", tagMode: "OR" }),
    ),
    400,
  );
});

test("queryFolderWorks / queryFolderGroups は条件・グループの値・チップを木にして評価し、seed を載せない", async () => {
  const adapter = adapterWithWorks();
  const folder = {
    name: "テスト",
    condition: { type: "and", children: [] } as Condition,
    groupBy: { kind: "prefix", prefix: "cv" } as const,
  };
  const page = await queryFolderWorks(
    adapter,
    "UTC",
    folder,
    parseSmartFolderWorksRequest({ sort: "random", seed: "5", group: "a", tags: [] }),
  );
  assert.deepEqual(
    page.items.map((item) => item.id),
    ["w1"],
  );

  const groups = await queryFolderGroups(
    adapter,
    "UTC",
    folder,
    parseSmartFolderGroupsRequest({
      groupBy: "prefix:cv",
      groupSort: "count-desc",
    }),
  );
  assert.deepEqual(groups.map((g) => [g.value, g.count]).sort(), [
    ["a", 1],
    ["b", 1],
  ]);

  await assert.rejects(
    queryFolderWorks(
      adapter,
      "UTC",
      { name: folder.name, condition: folder.condition, groupBy: null },
      parseSmartFolderWorksRequest({ sort: "id-asc", group: "a", tags: [] }),
    ),
    HTTPException,
  );
});

test("グループの値は正規化し、不正なら 400 にする", async () => {
  const adapter = adapterWithWorks();
  const request = parseSmartFolderWorksRequest({ sort: "id-asc", group: "A", tags: [] });
  const cv = {
    name: "テスト",
    condition: { type: "and", children: [] } as Condition,
    groupBy: { kind: "prefix", prefix: "cv" } as const,
  };
  // 値の trim・正規化はタグと同じ（前後に空白のある " a " が、正規形の "a" と一致する）
  const page = await queryFolderWorks(adapter, "UTC", cv, { ...request, group: " a " });
  assert.deepEqual(
    page.items.map((item) => item.id),
    ["w1"],
  );

  const rejected = async (
    folder: typeof cv | { name: string; condition: Condition; groupBy: GroupBy },
    group: string,
  ) => {
    await assert.rejects(
      queryFolderWorks(adapter, "UTC", folder, { ...request, group }),
      (error) => error instanceof HTTPException && error.status === 400,
    );
  };
  await rejected(cv, "   ");
  await rejected(
    { name: cv.name, condition: cv.condition, groupBy: { kind: "tag" } },
    "@year/2025",
  );
  await rejected({ name: cv.name, condition: cv.condition, groupBy: { kind: "tag" } }, "");
  await rejected(
    { name: cv.name, condition: cv.condition, groupBy: { kind: "addedYear" } },
    "20x5",
  );
  await rejected({ name: cv.name, condition: cv.condition, groupBy: { kind: "addedYear" } }, "25");
  const year = await queryFolderWorks(
    adapter,
    "UTC",
    { name: cv.name, condition: cv.condition, groupBy: { kind: "addedYear" } },
    { ...request, group: "2026" },
  );
  assert.equal(year.total, 2);
});

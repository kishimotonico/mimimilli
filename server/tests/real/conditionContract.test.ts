// 条件の木の評価（ADR-0040）: 同じ作品データの fixture adapter と real adapter に同じ木を渡し、
// 順序付きの作品 ID 列・total・stats・グループの値と件数・件数を比べる。固定時刻で回す。
import assert from "node:assert/strict";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  emptyDlsiteState,
  groupSortIdSchema,
  sortIdSchema,
  EMPTY_QUERY,
  extraViolation,
  libraryQuerySchema,
  queryToCondition,
  type Condition,
  type GroupValueItem,
  type GroupBy,
  type GroupSortId,
  type WorkRecord,
  type WorkSummary,
} from "@mimimilli/shared";
import { deriveCoverVersion } from "../../src/adapter/media.ts";
import type { DataAdapter } from "../../src/adapter/index.ts";
import type { EvalContext } from "../../src/adapter/condition.ts";
import { createFixtureAdapter } from "../../src/adapters/fixture/index.ts";
import { openDb } from "../../src/adapters/real/db.ts";
import { configureRoot } from "../helpers/rootFolder.ts";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { writeSampleCover } from "../helpers/sampleLibrary.ts";
import { makeTestDirectory, type TestDirectory } from "../helpers/testDirectory.ts";
import { and, dateRange, not, or, tag, under } from "../helpers/conditionTree.ts";
import { nts } from "../helpers/tag.ts";
import {
  coverFieldsFromCover,
  createWorkRepos,
  folderFixtureWork,
  makeWorkSummary,
  resolvedDuration,
  upsertTestWork,
} from "../helpers/workTestUtils.ts";

const NOW = Date.parse("2026-06-15T12:00:00.000Z");
const JST = "Asia/Tokyo";
const JST_OFFSET = 9 * 3_600_000;
const ctx: EvalContext = { now: NOW, timeZone: JST };
const DAY = 86_400_000;
const iso = (ms: number): string => new Date(ms).toISOString();

let sharedDirectory: TestDirectory | null = null;
/** 絞った実行で何も作らないよう、最初に必要になるまで作らない */
function getSharedDirectory(): TestDirectory {
  sharedDirectory ??= makeTestDirectory("condition-contract", { manual: true });
  return sharedDirectory;
}
const libraryRoot = (): string => join(getSharedDirectory().path, "lib");

const titles = ["ＡＳＭＲ カタカナ", "asmr かたかな", "École", "Alpha", "耳かき", "ヴォイス", ""];
const durations = [null, 0, 600, 3599, 3600, 3601, 7200, null];
const addedAts = [
  iso(NOW - 30 * DAY),
  iso(NOW - 30 * DAY - 1),
  iso(NOW - 30 * DAY + 1),
  iso(NOW - DAY),
  "2025-12-31T23:59:59.999Z",
  "2026-01-01T00:00:00.000Z",
  iso(NOW - 400 * DAY),
  iso(NOW),
  "2025-12-31T15:00:00.000Z",
  "2025-12-31T14:59:59.999Z",
  "2025-12-31T15:30:00.000Z",
];
const playedAts = [
  null,
  iso(NOW - 7 * DAY),
  iso(NOW - 7 * DAY - 1),
  iso(NOW - 7 * DAY + 1),
  iso(NOW),
  null,
  iso(NOW - 200 * DAY),
  "2026-03-14T15:00:00.000Z",
  "2026-03-15T14:59:59.999Z",
  "2026-03-15T15:00:00.000Z",
  null,
  iso(NOW - 3 * DAY),
  iso(NOW - 60 * DAY),
  iso(NOW - 1),
  "2026-03-16T00:00:00.000Z",
  iso(NOW - 30 * DAY),
  null,
];
const tagSets = [
  ["cv/水瀬なずな", "asmr", "気分/睡眠用"],
  ["cv/霧島レイ", "気分/作業用"],
  ["cv/水瀬なずな", "催眠", "シリーズ/夜"],
  ["サークル/夜想曲", "添い寝", "ASMR", "サークル/Alpha"],
  [],
  ["耳かき", "催眠", "cv"],
  ["hoge/fuga/piyo/aaa/bbb", "hoge/fuga/ccc", "hoge/ddd"],
  ["aa/bb /cc", "aa/bb/dd", "aa/bbx"],
  ["path0", "path.", "path/😀", "path/ab/c"],
  ["hoge/fugax/1", "hoge/fuga", "気分/作業用"],
  ["cv/霧島レイ", "hoge/fuga/zzz", "asmr"],
];

function coverFor(index: number, id: string): WorkSummary["cover"] {
  if (index % 5 !== 0) return null;
  const dir = join(libraryRoot(), id);
  mkdirSync(dir, { recursive: true });
  const coverPath = join(dir, "cover.jpg");
  if (!existsSync(coverPath)) writeSampleCover(coverPath);
  const stat = statSync(coverPath);
  return {
    image: "cover.jpg",
    dimensions: { width: 6, height: 4 },
    version: deriveCoverVersion(id, undefined, { size: stat.size, mtimeMs: stat.mtimeMs }),
  };
}

function summary(index: number): WorkSummary {
  const id = `work-${String(index).padStart(3, "0")}`;
  const status = index % 9 === 0 ? "missing" : index % 13 === 0 ? "error" : "ok";
  return makeWorkSummary({
    id,
    title: titles[index % titles.length]!,
    cover: coverFor(index, id),
    status,
    physicalPath: join(libraryRoot(), id),
    totalDurationSec: durations[index % durations.length]!,
    addedAt: addedAts[(index * 5 + 1) % addedAts.length]!,
    errorMessage: status === "error" ? "probe error" : null,
    tags: nts(tagSets[index % tagSets.length]!),
    trackCount: (index % 3) + 1,
    bookmarked: index % 3 === 0,
    lastPlayedAt: playedAts[index % playedAts.length]!,
    dlsite:
      index % 4 === 0
        ? { ...emptyDlsiteState(), rjCode: `RJ${String(1000000 + index).padStart(8, "0")}` }
        : emptyDlsiteState(),
  });
}

function fullWork(item: WorkSummary): WorkRecord {
  const { trackCount, ...rest } = item;
  const { coverKind, coverImage } = coverFieldsFromCover(item.cover);
  const playlistId = crypto.randomUUID();
  return {
    ...rest,
    coverKind,
    coverImage,
    defaultPlaylistId: playlistId,
    createdAt: item.addedAt,
    playlists: [
      {
        id: playlistId,
        name: "default",
        tracks: Array.from({ length: trackCount }, (_, index) => ({
          id: crypto.randomUUID(),
          title: `track-${index}`,
          file: `track-${index}.wav`,
          ...resolvedDuration(60),
        })),
      },
    ],
    resume: null,
  };
}

let datasetCache: WorkSummary[] | null = null;
function datasetItems(): WorkSummary[] {
  datasetCache ??= Array.from({ length: 56 }, (_, index) => summary(index));
  return datasetCache;
}

/** 意味表の境界（長さ不明・未再生・基準時刻ちょうど・不明な値）を踏む葉 */
const leaves: Condition[] = [
  tag("cv/水瀬なずな"),
  tag("asmr"),
  tag("存在しないタグ"),
  under("cv"),
  under("気分"),
  under("存在しない"),
  under("hoge/fuga"),
  under("aa/bb "),
  under("path"),
  { type: "duration", op: "gte", sec: 600 },
  { type: "duration", op: "gte", sec: 3600 },
  { type: "duration", op: "lte", sec: 3600 },
  { type: "duration", op: "lte", sec: 0 },
  { type: "bookmarked" },
  { type: "played" },
  { type: "played", op: "within", days: 7 },
  { type: "played", op: "within", days: 1 },
  { type: "played", op: "before", days: 7 },
  { type: "played", op: "before", days: 1 },
  { type: "added", op: "within", days: 30 },
  { type: "added", op: "within", days: 1 },
  { type: "added", op: "before", days: 30 },
  { type: "added", op: "before", days: 1 },
  dateRange("addedRange", { from: "2026-01-01", to: "2026-01-01" }),
  dateRange("addedRange", { from: "2025-12-31" }),
  dateRange("addedRange", { to: "2025-12-31" }),
  dateRange("playedRange", { from: "2026-03-15", to: "2026-03-15" }),
  dateRange("playedRange", { from: "2026-03-15" }),
  dateRange("playedRange", { to: "2026-03-14" }),
  { type: "addedYear", year: "2026" },
  { type: "addedYear", year: "2025" },
  { type: "addedYear", year: "1999" },
  { type: "hasError" },
  { type: "text", q: "asmr" },
  { type: "text", q: "かたかな" },
  { type: "text", q: "RJ01000004" },
  { type: "text", q: "01000008" },
  { type: "text", q: "" },
];

let rngState = 0x6d2b79f5;
function next(): number {
  rngState = Math.imul(rngState ^ (rngState >>> 15), rngState | 1);
  rngState ^= rngState + Math.imul(rngState ^ (rngState >>> 7), rngState | 61);
  return (rngState ^ (rngState >>> 14)) >>> 0;
}
const pick = <T>(items: readonly T[]): T => items[next() % items.length]!;

function randomTree(depth: number): Condition {
  const roll = next() % 10;
  if (depth === 0 || roll < 4) return pick(leaves);
  if (roll < 6) return not(randomTree(depth - 1));
  const children = Array.from({ length: next() % 4 }, () => randomTree(depth - 1));
  return roll < 8 ? and(...children) : or(...children);
}

const trees: Condition[] = [
  and(),
  or(),
  not(and()),
  ...leaves.flatMap((leaf): Condition[] => [
    leaf,
    not(leaf),
    and(leaf),
    or(leaf, not(leaf)),
    not(not(leaf)),
  ]),
  ...Array.from({ length: 160 }, () => randomTree(3)),
];

const groupBys: GroupBy[] = [
  { kind: "prefix", prefix: "cv" },
  { kind: "prefix", prefix: "気分" },
  { kind: "prefix", prefix: "tag" },
  { kind: "prefix", prefix: "hoge" },
  { kind: "tag" },
  { kind: "addedYear" },
];

interface Adapters {
  fixture: DataAdapter;
  real: DataAdapter;
}

/** 全テストが読み取りだけなので、DB の用意（約1秒）はファイルで1回だけ行う */
let shared: Promise<Adapters> | null = null;
after(() => sharedDirectory?.cleanup());
function setup(): Promise<Adapters> {
  shared ??= createAdapters();
  return shared;
}

async function createAdapters(): Promise<Adapters> {
  const directory = getSharedDirectory();
  const catalogPath = join(directory.path, "catalog.db");
  const userPath = join(directory.path, "user.db");
  const root = libraryRoot();
  mkdirSync(root, { recursive: true });
  const real = directory.own(
    createTestRealAdapter({ database: { kind: "files", catalogPath, userPath } }),
  );
  await configureRoot(real, root);
  const db = openDb({ kind: "files", catalogPath, userPath });
  const { catalog, user } = createWorkRepos(db);
  for (const item of datasetItems()) {
    const work = fullWork(item);
    const source = work.cover && statSync(join(work.physicalPath, work.cover.image));
    upsertTestWork(catalog, user, work, undefined, source ?? undefined);
  }
  db.sqlite
    .query(
      "INSERT INTO user.work_states (work_id, added_at, bookmarked, last_played_at) VALUES (?, ?, 1, NULL)",
    )
    .run("orphan-user-work", iso(NOW));
  db.close();
  const fixture = createFixtureAdapter({ works: datasetItems().map(folderFixtureWork) });
  await fixture.beginRootReconfiguration(await fixture.resolveRootFolder(root));
  await fixture.completeRootReconfiguration();
  return { fixture, real };
}

/** カバーの version は実ファイルの stat 由来で adapter ごとに決まるため、同一性は作品とファイルで見る */
function normalizeGroupValues(items: GroupValueItem[]) {
  return items.map((item) => ({
    ...item,
    covers: item.covers.map(({ workId, image }) => ({ workId, image })),
  }));
}

type ValueKeys = Omit<GroupValueItem, "covers">;

/** 並びの意味を core・SQL と独立に書いた比較。第1キーで並べ、同順位は読み・値の UTF-16 順ではなく UTF-8 バイト順 */
function expectedValueOrder(items: ValueKeys[], groupSort: GroupSortId): string[] {
  const bytes = (a: string, b: string) => Buffer.compare(Buffer.from(a), Buffer.from(b));
  const name = (a: ValueKeys, b: ValueKeys) =>
    bytes(a.sortKey, b.sortKey) || bytes(a.value, b.value);
  const primary: Record<GroupSortId, (a: ValueKeys, b: ValueKeys) => number> = {
    "count-desc": (a, b) => b.count - a.count || name(a, b),
    "count-asc": (a, b) => a.count - b.count || name(a, b),
    "name-asc": name,
    "name-desc": (a, b) => name(b, a),
    "duration-desc": (a, b) => b.durationSec - a.durationSec || name(a, b),
    "duration-asc": (a, b) => a.durationSec - b.durationSec || name(a, b),
    "added-desc": (a, b) => bytes(b.lastAddedAt, a.lastAddedAt) || name(a, b),
    "last-played": (a, b) =>
      a.lastPlayedAt === null || b.lastPlayedAt === null
        ? Number(a.lastPlayedAt === null) - Number(b.lastPlayedAt === null) || name(a, b)
        : bytes(b.lastPlayedAt, a.lastPlayedAt) || name(a, b),
  };
  return [...items].sort(primary[groupSort]).map((item) => item.value);
}

test("条件の木の一覧は fixture と real で作品の項目全体・total・stats が一致する", async () => {
  const { fixture, real } = await setup();
  for (const condition of trees) {
    const sort = pick(sortIdSchema.options);
    const query = {
      condition,
      sort,
      seed: sort === "random" ? next() & 0x7fffffff : undefined,
      page: (next() % 4) + 1,
      limit: (next() % 12) + 1,
      ...(next() % 5 === 0
        ? {
            ids: datasetItems()
              .slice(0, 20)
              .map((work) => work.id),
          }
        : {}),
    };
    const expected = await fixture.queryWorks(query, ctx);
    const actual = await real.queryWorks(query, ctx);
    const label = JSON.stringify(query);
    assert.deepEqual(actual.items, expected.items, `items: ${label}`);
    assert.equal(actual.total, expected.total, `total: ${label}`);
    assert.deepEqual(actual.stats, expected.stats, `stats: ${label}`);
  }
});

test("条件の木のグループの値一覧は fixture と real で値・件数・時間・読み・最新日時・カバー・並びが一致する", async () => {
  const { fixture, real } = await setup();
  let turn = 0;
  for (const condition of trees) {
    for (const groupBy of groupBys) {
      const groupSort = groupSortIdSchema.options[turn++ % groupSortIdSchema.options.length]!;
      assert.deepEqual(
        normalizeGroupValues(await real.groupWorks({ condition, groupBy, groupSort }, ctx)),
        normalizeGroupValues(await fixture.groupWorks({ condition, groupBy, groupSort }, ctx)),
        JSON.stringify({ condition, groupBy, groupSort }),
      );
    }
  }
});

test("値一覧の8種の並びは、同順位（値が同数・同時間・同日時・再生なし）も含めて fixture と real で一致する", async () => {
  const { fixture, real } = await setup();
  for (const groupBy of groupBys) {
    for (const groupSort of groupSortIdSchema.options) {
      const actual = normalizeGroupValues(
        await real.groupWorks({ condition: and(), groupBy, groupSort }, ctx),
      );
      const expected = normalizeGroupValues(
        await fixture.groupWorks({ condition: and(), groupBy, groupSort }, ctx),
      );
      assert.deepEqual(actual, expected, JSON.stringify({ groupBy, groupSort }));
      assert.deepEqual(
        actual.map((item) => item.value),
        expectedValueOrder(actual, groupSort),
        `独立の期待値: ${JSON.stringify({ groupBy, groupSort })}`,
      );
    }
  }
});

test("条件の木の件数は fixture と real で一致し、入力順に返る", async () => {
  const { fixture, real } = await setup();
  assert.deepEqual(
    await real.countByConditions(trees, ctx),
    await fixture.countByConditions(trees, ctx),
  );
  assert.deepEqual(await real.countByConditions([], ctx), []);
  assert.deepEqual(await fixture.countByConditions([], ctx), []);
});

/** 日本時間の暦日（YYYY-MM-DD）。UTC の時刻に +9 時間して切り出す、core・SQL と独立の計算 */
const jstDate = (instant: string): string =>
  new Date(Date.parse(instant) + JST_OFFSET).toISOString().slice(0, 10);

const ids = (predicate: (work: WorkSummary) => boolean) => (): string[] =>
  datasetItems()
    .filter(predicate)
    .map((work) => work.id);

/** 意味表を core・SQL と独立に書いた期待値。両実装が同じ誤りをしていないことを見る */
const semanticCases: Array<{ name: string; condition: Condition; expected: () => string[] }> = [
  {
    name: "not(duration lte 3600) は長さ不明を含む",
    condition: and(not({ type: "duration", op: "lte", sec: 3600 })),
    expected: ids((w) => w.totalDurationSec === null || w.totalDurationSec > 3600),
  },
  {
    name: "duration lte 3600 は長さ不明を含まず、ちょうど3600を含む",
    condition: and({ type: "duration", op: "lte", sec: 3600 }),
    expected: ids((w) => w.totalDurationSec !== null && w.totalDurationSec <= 3600),
  },
  {
    name: "not(played) は未再生",
    condition: and(not({ type: "played" })),
    expected: ids((w) => w.lastPlayedAt === null),
  },
  {
    name: "played within は基準時刻ちょうどを含み、1ms 前を含まない",
    condition: and({ type: "played", op: "within", days: 7 }),
    expected: ids((w) => w.lastPlayedAt !== null && w.lastPlayedAt >= iso(NOW - 7 * DAY)),
  },
  {
    name: "played before は一度も再生していない作品を含まない",
    condition: and({ type: "played", op: "before", days: 7 }),
    expected: ids((w) => w.lastPlayedAt !== null && w.lastPlayedAt < iso(NOW - 7 * DAY)),
  },
  {
    name: "not(played within) は未再生と範囲外",
    condition: and(not({ type: "played", op: "within", days: 7 })),
    expected: ids((w) => w.lastPlayedAt === null || w.lastPlayedAt < iso(NOW - 7 * DAY)),
  },
  {
    name: "added within は基準時刻ちょうどを含む",
    condition: and({ type: "added", op: "within", days: 30 }),
    expected: ids((w) => w.addedAt >= iso(NOW - 30 * DAY)),
  },
  {
    name: "added before は基準時刻ちょうどを含まない",
    condition: and({ type: "added", op: "before", days: 30 }),
    expected: ids((w) => w.addedAt < iso(NOW - 30 * DAY)),
  },
  {
    name: "addedRange は始めの日の 0:00 ちょうどから終わりの日の 23:59:59.999 までを日本時間で含む",
    condition: and(dateRange("addedRange", { from: "2026-01-01", to: "2026-01-01" })),
    expected: ids((w) => jstDate(w.addedAt) === "2026-01-01"),
  },
  {
    name: "addedRange は始めだけでも終わりだけでも使える",
    condition: and(dateRange("addedRange", { from: "2026-01-01" })),
    expected: ids((w) => jstDate(w.addedAt) >= "2026-01-01"),
  },
  {
    name: "addedRange の終わりだけは、その日の終わりまでを含む",
    condition: and(dateRange("addedRange", { to: "2025-12-31" })),
    expected: ids((w) => jstDate(w.addedAt) <= "2025-12-31"),
  },
  {
    name: "playedRange は日本時間の暦日で境を比べ、未再生を含まない",
    condition: and(dateRange("playedRange", { from: "2026-03-15", to: "2026-03-15" })),
    expected: ids((w) => w.lastPlayedAt !== null && jstDate(w.lastPlayedAt) === "2026-03-15"),
  },
  {
    name: "playedRange の始めだけ・終わりだけ",
    condition: and(dateRange("playedRange", { from: "2026-03-15" })),
    expected: ids((w) => w.lastPlayedAt !== null && jstDate(w.lastPlayedAt) >= "2026-03-15"),
  },
  {
    name: "playedRange の終わりだけは未再生を含まない",
    condition: and(dateRange("playedRange", { to: "2026-03-14" })),
    expected: ids((w) => w.lastPlayedAt !== null && jstDate(w.lastPlayedAt) <= "2026-03-14"),
  },
  {
    name: "not(tagUnder) はそのパス配下のタグを持たない作品",
    condition: and(not(under("cv"))),
    expected: ids((w) => !w.tags.some((t) => t.startsWith("cv/"))),
  },
  {
    name: "tag は完全一致で、cv は cv/… に一致せず、接頭辞なしの cv だけに一致する",
    condition: and(tag("cv")),
    expected: ids((w) => w.tags.some((t) => t === "cv")),
  },
  {
    name: "tag の値は大文字小文字を区別する（asmr は ASMR に一致しない）",
    condition: and(tag("asmr")),
    expected: ids((w) => w.tags.some((t) => t === "asmr")),
  },
  {
    name: "tag の ASMR は asmr に一致しない",
    condition: and(tag("ASMR")),
    expected: ids((w) => w.tags.some((t) => t === "ASMR")),
  },
  {
    name: "tagUnder は cv/ で始まるタグだけに一致し、接頭辞なしの cv を含まない",
    condition: and(under("cv")),
    expected: ids((w) => w.tags.some((t) => t.startsWith("cv/"))),
  },
  {
    name: "tagUnder は深いパスに一致し、同じ段の別名（hoge/fugax/1 と素の hoge/fuga）を含まない",
    condition: and(under("hoge/fuga")),
    expected: ids((w) => w.tags.some((t) => t.startsWith("hoge/fuga/"))),
  },
  {
    name: "tagUnder は途中の段の末尾の空白を区別する（aa/bb / は aa/bb /cc だけに当たる）",
    condition: and(under("aa/bb ")),
    expected: ids((w) => w.tags.some((t) => t === "aa/bb /cc")),
  },
  {
    name: "tagUnder は path0・path. を含まず、path/ の後ろのサロゲートペアの文字には当たる",
    condition: and(under("path")),
    expected: ids((w) => w.tags.some((t) => t === "path/😀" || t === "path/ab/c")),
  },
  {
    name: "bookmarked はお気に入りだけ（作品が無い user 行は数えない）",
    condition: and({ type: "bookmarked" }),
    expected: ids((w) => w.bookmarked),
  },
  {
    name: "not(bookmarked) はお気に入りでない作品",
    condition: and(not({ type: "bookmarked" })),
    expected: ids((w) => !w.bookmarked),
  },
  {
    name: "addedYear は日本時間の1月1日 0:00 で年が分かれる",
    condition: and({ type: "addedYear", year: "2025" }),
    expected: ids((w) => jstDate(w.addedAt).startsWith("2025-")),
  },
  {
    name: "addedYear 2026 は日本時間の元日 0:00 ちょうどと 0:30 を含む",
    condition: and({ type: "addedYear", year: "2026" }),
    expected: ids((w) => jstDate(w.addedAt).startsWith("2026-")),
  },
  {
    name: "not(addedYear) はほかの年の作品",
    condition: and(not({ type: "addedYear", year: "2026" })),
    expected: ids((w) => !jstDate(w.addedAt).startsWith("2026-")),
  },
  {
    name: "text は全角・半角と大文字小文字を区別せず、タイトルとタグに一致する",
    condition: and({ type: "text", q: "asmr" }),
    expected: ids(
      (w) =>
        w.title.normalize("NFKC").toLowerCase().includes("asmr") ||
        w.tags.some((t) => t.normalize("NFKC").toLowerCase().includes("asmr")),
    ),
  },
  {
    name: "text はひらがなとカタカナを区別しない",
    condition: and({ type: "text", q: "かたかな" }),
    expected: ids((w) => w.title.includes("カタカナ") || w.title.includes("かたかな")),
  },
  {
    name: "text は RJ コードに一致する",
    condition: and({ type: "text", q: "RJ01000004" }),
    expected: ids((w) => w.dlsite.rjCode === "RJ01000004"),
  },
  {
    name: "hasError は missing と error の両方",
    condition: and({ type: "hasError" }),
    expected: ids((w) => w.status !== "ok"),
  },
];

test("意味表の境界が独立に書いた期待値と fixture・real の両方で一致する", async () => {
  const adapters = await setup();
  for (const { name, condition, expected: expectedIds } of semanticCases) {
    const expected = expectedIds();
    assert.ok(
      expected.length > 0 && expected.length < datasetItems().length,
      `${name}: 期待値が自明`,
    );
    const query = { condition, sort: "id-asc" as const, page: 1, limit: 500 };
    for (const [kind, adapter] of [
      ["fixture", adapters.fixture],
      ["real", adapters.real],
    ] as const) {
      const page = await adapter.queryWorks(query, ctx);
      assert.deepEqual(
        page.items.map((work) => work.id),
        expected,
        `${name} (${kind})`,
      );
    }
  }
});

test("circleName は独立に書いた期待値（サークルタグの値のバイト順の先頭）と fixture・real の両方で一致する", async () => {
  const adapters = await setup();
  const circle = (work: WorkSummary): string | null => {
    const values = work.tags.filter((t) => t.startsWith("サークル/")).map((t) => t.slice(5));
    return values.sort()[0] ?? null;
  };
  const expected = datasetItems().map((work) => [work.id, circle(work)]);
  assert.ok(
    expected.some(([, name]) => name === "Alpha"),
    "複数サークルは先頭を採る",
  );
  assert.ok(expected.some(([, name]) => name === null));
  const query = { condition: and(), sort: "id-asc" as const, page: 1, limit: 500 };
  for (const [kind, adapter] of [
    ["fixture", adapters.fixture],
    ["real", adapters.real],
  ] as const) {
    const page = await adapter.queryWorks(query, ctx);
    assert.deepEqual(
      page.items.map((work) => [work.id, work.circleName]),
      expected,
      kind,
    );
  }
});

test("real の random は同じ seed なら同じ並びで、ページを連結すると全件が重複・欠落なく並ぶ", async () => {
  const { real } = await setup();
  const limit = 10;
  const pageCount = Math.ceil(datasetItems().length / limit);
  const collect = async (seed: number): Promise<string[]> => {
    const pages = await Promise.all(
      Array.from({ length: pageCount }, (_, i) =>
        real.queryWorks({ condition: and(), sort: "random", seed, page: i + 1, limit }, ctx),
      ),
    );
    return pages.flatMap((page) => page.items.map((work) => work.id));
  };
  const first = await collect(12345);
  assert.deepEqual(await collect(12345), first);
  assert.deepEqual(
    [...first].sort(),
    datasetItems()
      .map((work) => work.id)
      .sort(),
  );
});

test("sort=random で seed が無いと fixture も real も拒否する", async () => {
  const adapters = await setup();
  const query = { condition: and(), sort: "random" as const, page: 1, limit: 5 };
  for (const adapter of [adapters.fixture, adapters.real]) {
    await assert.rejects(adapter.queryWorks(query, ctx), /seed/);
  }
});

const ZONES = ["UTC", "Asia/Tokyo", "America/New_York", "America/Santiago"] as const;

test("日付の述語・追加年のグループは、どのタイムゾーンでも fixture と real で一致する", async () => {
  const { fixture, real } = await setup();
  const dateTrees = leaves
    .filter((leaf) => /^(added|played)/.test(leaf.type))
    .flatMap((leaf) => [leaf, not(leaf)]);
  for (const timeZone of ZONES) {
    const zoned: EvalContext = { now: NOW, timeZone };
    for (const condition of dateTrees) {
      const query = { condition, sort: "id-asc" as const, page: 1, limit: 500 };
      const label = `${timeZone} ${JSON.stringify(condition)}`;
      assert.deepEqual(
        (await real.queryWorks(query, zoned)).items.map((work) => work.id),
        (await fixture.queryWorks(query, zoned)).items.map((work) => work.id),
        label,
      );
    }
    assert.deepEqual(
      await real.countByConditions(dateTrees, zoned),
      await fixture.countByConditions(dateTrees, zoned),
      timeZone,
    );
    for (const groupSort of groupSortIdSchema.options) {
      const groupQuery = { condition: and(), groupBy: { kind: "addedYear" as const }, groupSort };
      assert.deepEqual(
        normalizeGroupValues(await real.groupWorks(groupQuery, zoned)),
        normalizeGroupValues(await fixture.groupWorks(groupQuery, zoned)),
        `${timeZone} ${groupSort}`,
      );
    }
  }
});

test("日本時間の1月1日 0:30 の追加は、述語とグループの両方でその年に入り、年の件数と一覧が一致する", async () => {
  const { fixture, real } = await setup();
  const jstYear = (instant: string): string => jstDate(instant).slice(0, 4);
  const expectedCounts = new Map<string, number>();
  for (const work of datasetItems()) {
    expectedCounts.set(jstYear(work.addedAt), (expectedCounts.get(jstYear(work.addedAt)) ?? 0) + 1);
  }
  const newYear = datasetItems().find((work) => work.addedAt === "2025-12-31T15:30:00.000Z");
  assert.ok(newYear, "データに日本時間の元日 0:30 の作品がある");
  assert.equal(jstYear(newYear.addedAt), "2026");
  for (const [kind, adapter] of [
    ["fixture", fixture],
    ["real", real],
  ] as const) {
    const groups = await adapter.groupWorks(
      { condition: and(), groupBy: { kind: "addedYear" }, groupSort: "name-desc" },
      ctx,
    );
    assert.deepEqual(
      groups.map((group) => [group.value, group.count]),
      [...expectedCounts].sort(([a], [b]) => (a < b ? 1 : -1)),
      `${kind}: 年の値と件数`,
    );
    for (const [year, count] of expectedCounts) {
      const page = await adapter.queryWorks(
        {
          condition: and({ type: "addedYear", year }),
          sort: "id-asc",
          page: 1,
          limit: 500,
        },
        ctx,
      );
      assert.equal(page.total, count, `${kind}: ${year} の一覧`);
      assert.equal(
        page.items.some((work) => work.id === newYear.id),
        year === "2026",
        `${kind}: ${year}`,
      );
    }
  }
});

// ── extra（任意の入れ子）と、欄と extra の混在 ──────────────────

/** 節400ちょうどの最悪の形の extra。6段の背骨の各段の先頭の子に次の段を置き、残りは not(述語) で埋める */
function worstCaseExtra(): Condition {
  const levels = 6;
  // and の段は not(tag)（2節）194個、or の段は tag 5個で、背骨と葉を足して節がちょうど400、述語は200
  const fillerCount = [65, 1, 65, 2, 64, 2];
  let spine: Condition = tag("cv/水瀬なずな");
  for (let level = levels - 1; level >= 0; level--) {
    const isAnd = level % 2 === 0;
    const fillers = Array.from({ length: fillerCount[level]! }, (_, i) =>
      isAnd ? not(tag(`nope-${level}-${i}`)) : tag(`nope-${level}-${i}`),
    );
    spine = isAnd ? and(spine, ...fillers) : or(spine, ...fillers);
  }
  return spine;
}

function countNodes(condition: Condition): number {
  if (condition.type === "not") return 1 + countNodes(condition.child);
  if (condition.type === "and" || condition.type === "or") {
    return 1 + condition.children.reduce((sum, child) => sum + countNodes(child), 0);
  }
  return 1;
}

/** SQL は and・or の子を左結合の AND・OR でつなぐ。先頭の子が最も深い（子 n 個なら先頭は n-1 段）。述語は CASE で3段 */
function sqlDepthEstimate(condition: Condition): number {
  switch (condition.type) {
    case "not":
      return sqlDepthEstimate(condition.child) + 1;
    case "and":
    case "or": {
      const n = condition.children.length;
      return (
        Math.max(
          ...condition.children.map(
            (child, i) => sqlDepthEstimate(child) + (i === 0 ? n - 1 : n - i),
          ),
        ) + 1
      );
    }
    default:
      return 3;
  }
}

test("最悪の形の木（ルートの子100で extra を先頭、6段、節400ちょうど）で、SQL は式の深さの上限に届かず core と同じ結果になる", async () => {
  const { fixture, real } = await setup();
  const extra = worstCaseExtra();
  assert.equal(countNodes(extra), 400);
  assert.equal(extraViolation(extra), null);
  const root = and(extra, ...Array.from({ length: 99 }, (_, i) => not(tag(`nope-root-${i}`))));
  assert.equal(root.type === "and" && root.children.length, 100);
  const depth = sqlDepthEstimate(root);
  assert.ok(depth >= 100 && depth < 1000, `SQL の式の深さの見積もり: ${depth}`);
  const query = { condition: root, sort: "id-asc" as const, page: 1, limit: 500 };
  const expected = await fixture.queryWorks(query, ctx);
  const actual = await real.queryWorks(query, ctx);
  assert.deepEqual(
    actual.items.map((work) => work.id),
    expected.items.map((work) => work.id),
  );
  assert.ok(expected.total > 0 && expected.total < datasetItems().length);
  assert.deepEqual(
    await real.countByConditions([root], ctx),
    await fixture.countByConditions([root], ctx),
  );
});

const extraPool: Condition[] = [
  tag("cv/水瀬なずな"),
  tag("asmr"),
  tag("催眠"),
  under("cv"),
  under("気分"),
  under("hoge/fuga"),
  { type: "text", q: "asmr" },
  { type: "text", q: "かたかな" },
  { type: "bookmarked" },
  { type: "hasError" },
  { type: "played" },
  { type: "played", op: "within", days: 7 },
  { type: "played", op: "before", days: 30 },
  dateRange("playedRange", { from: "2026-03-15" }),
  { type: "added", op: "within", days: 30 },
  { type: "added", op: "before", days: 400 },
  { type: "addedYear", year: "2026" },
  dateRange("addedRange", { from: "2025-12-31", to: "2026-01-01" }),
  { type: "duration", op: "gte", sec: 600 },
  { type: "duration", op: "lte", sec: 3600 },
  { type: "duration", op: "gte", sec: 90 },
];

function randomExtra(depth: number): Condition {
  const roll = next() % 10;
  if (depth === 0 || roll < 4) return pick(extraPool);
  if (roll < 6) return not(randomExtra(depth - 1));
  const children = Array.from({ length: (next() % 3) + 1 }, () => randomExtra(depth - 1));
  return roll < 8 ? and(...children) : or(...children);
}

test("任意の入れ子の extra と、欄と extra を混ぜた検索条件は、fixture と real で同じ結果になる", async () => {
  const { fixture, real } = await setup();
  let mixed = 0;
  for (let round = 0; round < 150; round++) {
    const raw = {
      ...EMPTY_QUERY,
      ...(next() % 3 === 0 ? { bookmarked: next() % 2 === 0 } : {}),
      ...(next() % 3 === 0 ? { tags: { all: [{ kind: "tag", tag: "asmr" }], none: [] } } : {}),
      ...(next() % 3 === 0 ? { lastPlayed: { kind: "exists" } } : {}),
      extra: randomExtra(1 + (next() % 4)),
    };
    const parsed = libraryQuerySchema.safeParse(raw);
    if (!parsed.success) continue;
    const condition = queryToCondition(parsed.data);
    if (parsed.data.extra !== null && parsed.data.bookmarked !== null) mixed++;
    const query = { condition, sort: "id-asc" as const, page: 1, limit: 500 };
    assert.deepEqual(
      (await real.queryWorks(query, ctx)).items.map((work) => work.id),
      (await fixture.queryWorks(query, ctx)).items.map((work) => work.id),
      JSON.stringify(raw),
    );
  }
  assert.ok(mixed > 5, `欄と extra の混在が少ない: ${mixed}`);
});

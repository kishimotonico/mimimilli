import { sep } from "node:path";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  canonicalDlsiteProductCode,
  LIBRARY_LOOKUP_LIMIT,
  relativeWithinRoot,
  withNormalizeTagBatchCache,
} from "@mimimilli/shared";
import type {
  GroupSortId,
  GroupValueItem,
  LibraryLookupResponse,
  NormalizedTag,
  PathCount,
  Condition,
  GroupBy,
  MissingWork,
  Work,
  WorkIdsResponse,
  WorkspacePath,
  WorksPage,
} from "@mimimilli/shared";
import type {
  ConditionGroupQuery,
  ConditionWorkIdsQuery,
  ConditionWorksQuery,
  EvalContext,
} from "../../adapter/condition.ts";
import { worksOrderOf, type WorksOrder } from "../../core/worksQuery.ts";
import { sortByRandomOrder } from "../../core/randomOrder.ts";
import { buildPathCounts } from "../../core/groupValues.ts";
import type { LookupKeys } from "../../core/libraryLookup.ts";
import { yearBuckets } from "../../core/yearBuckets.ts";
import { compileCondition } from "./conditionSql.ts";
import type { CoverSnapshotInput } from "./coverSnapshot.ts";
import { getCategoryLogger } from "../../lib/logger.ts";
import { logDataIntegritySkips } from "./dataIntegrity.ts";
import type { Db } from "./db.ts";
import { works } from "./catalogSchema.ts";
import {
  likeDescendantsPrefix,
  likeStrictDescendantPrefixSql,
  SQL_LIKE_ESCAPE_CLAUSE,
} from "./paths.ts";
import type { ProbeCacheEntry } from "./probe.ts";
import { fetchProbeCache as fetchProbeCacheFromDb } from "./probe.ts";
import {
  getAllScanWorkStates as getAllScanWorkStatesFromDb,
  getScanWorkStates as getScanWorkStatesFromDb,
} from "./scanWorkQueries.ts";
import {
  getCoverLocation as getCoverLocationFromDb,
  getWorkPlacement as getWorkPlacementFromDb,
  hasTrackFile as hasTrackFileFromDb,
} from "./workMediaQueries.ts";
import {
  groupValueSql,
  rjCodeNormalizedSql,
  chunk,
  inClausePlaceholders,
  SQLITE_IN_CHUNK_SIZE,
  WORK_DETAIL_SELECT,
  WORK_LIST_SELECT,
  WORKS_QUERY_FROM,
  worksOrderSql,
} from "./workQuerySql.ts";
import {
  groupValueRowsSchema,
  type ListSummariesResult,
  parseStoredWorkDetailRow,
  parseStoredWorkRow,
  PersistentDataError,
  type RawVariantRow,
  type SummaryLoadSkip,
  toWorkListItem,
  toWorkSummary,
  type WorkDetailParts,
  workRowIdOf,
} from "./workRowMapping.ts";
import { deriveCoverVersion } from "../../adapter/media.ts";
import { groupTagNamesByWork, tagNamesByWork } from "./workTagQueries.ts";

const queryWorksLogger = getCategoryLogger("http");

const tagNameRowsSchema = z.array(z.object({ name: z.unknown() }));

const coverSourceRowsSchema = z.array(
  z.object({ id: z.string(), size: z.number(), mtimeMs: z.number() }),
);

const coverSnapshotRowsSchema = z.array(
  z.object({
    id: z.string(),
    coverImage: z.string().nullable(),
    coverWidth: z.number().nullable(),
    coverHeight: z.number().nullable(),
    sourceSize: z.number().nullable(),
    sourceMtimeMs: z.number().nullable(),
  }),
);

const integritySkipRowsSchema = z.array(z.object({ workId: z.string(), reason: z.string() }));

const workIdRowsSchema = z.array(
  z.object({ id: z.string(), bookmarked: z.number(), physicalPath: z.string() }),
);

function previousPathOf(root: string, physicalPath: string): WorkspacePath | null {
  return relativeWithinRoot(physicalPath, root);
}

export class WorkQueryRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  private tagMap(workIds?: string[]): Map<string, unknown[]> {
    return tagNamesByWork(this.db, workIds);
  }

  private variantsForWork(workId: string): RawVariantRow[] {
    return this.variantsForWorks([workId]).get(workId) ?? [];
  }

  /** 作品ごとの構成とトラック。問い合わせは作品900件につき1回 */
  private variantsForWorks(workIds: readonly string[]): Map<string, RawVariantRow[]> {
    const byWork = new Map<string, RawVariantRow[]>();
    for (const ids of chunk([...workIds], SQLITE_IN_CHUNK_SIZE)) {
      for (const [workId, variants] of this.variantRowsOf(ids)) byWork.set(workId, variants);
    }
    return byWork;
  }

  private variantRowsOf(workIds: string[]): Map<string, RawVariantRow[]> {
    const rows = this.db.sqlite
      .query(
        `
          SELECT
            variants.work_id AS workId,
            variants.id AS variantId,
            variants.name AS variantName,
            variants.position AS variantPosition,
            tracks.id AS trackId,
            tracks.title AS trackTitle,
            tracks.file AS trackFile,
            tracks.start AS trackStart,
            tracks.end AS trackEnd,
            tracks.position AS trackPosition
          FROM main.variants AS variants
          LEFT JOIN main.tracks AS tracks
            ON tracks.work_id = variants.work_id
           AND tracks.variant_id = variants.id
          WHERE variants.work_id IN (${inClausePlaceholders(workIds.length)})
          ORDER BY variants.work_id ASC, variants.position ASC, variants.id COLLATE BINARY ASC,
                   tracks.position ASC, tracks.id COLLATE BINARY ASC
        `,
      )
      .all(...workIds) as Array<{
      workId: string;
      variantId: string;
      variantName: string;
      variantPosition: number;
      trackId: string | null;
      trackTitle: string | null;
      trackFile: string | null;
      trackStart: number | null;
      trackEnd: number | null;
      trackPosition: number | null;
    }>;
    const byWork = new Map<string, RawVariantRow[]>();
    const variantsByKey = new Map<string, RawVariantRow>();
    for (const row of rows) {
      const key = `${row.workId}\n${row.variantId}`;
      let variant = variantsByKey.get(key);
      if (!variant) {
        variant = {
          id: row.variantId,
          name: row.variantName,
          position: row.variantPosition,
          tracks: [],
        };
        variantsByKey.set(key, variant);
        const list = byWork.get(row.workId);
        if (list) list.push(variant);
        else byWork.set(row.workId, [variant]);
      }
      if (
        row.trackId !== null &&
        row.trackTitle !== null &&
        row.trackFile !== null &&
        row.trackPosition !== null
      ) {
        variant.tracks.push({
          id: row.trackId,
          title: row.trackTitle,
          file: row.trackFile,
          start: row.trackStart,
          end: row.trackEnd,
          position: row.trackPosition,
        });
      }
    }
    return byWork;
  }

  fetchWorkDetail(id: string): WorkDetailParts | null {
    const raw = this.db.sqlite.query(`${WORK_DETAIL_SELECT} WHERE works.id = ?`).all(id).at(0);
    if (raw === undefined) return null;
    return {
      row: parseStoredWorkDetailRow(raw, this.tagMap([id]).get(id) ?? []),
      rawVariants: this.variantsForWork(id),
    };
  }

  /**
   * 作品の詳細をまとめて引く。問い合わせは作品900件につき行・タグ・構成で3回。
   * catalog に無い ID は結果に入れず、保存値が読めない作品は skipped へ回す
   */
  fetchWorkDetails(ids: readonly string[]): {
    details: Map<string, WorkDetailParts>;
    skipped: SummaryLoadSkip[];
  } {
    const details = new Map<string, WorkDetailParts>();
    const skipped: SummaryLoadSkip[] = [];
    for (const idChunk of chunk([...new Set(ids)], SQLITE_IN_CHUNK_SIZE)) {
      const rows = this.db.sqlite
        .query(`${WORK_DETAIL_SELECT} WHERE works.id IN (${inClausePlaceholders(idChunk.length)})`)
        .all(...idChunk);
      const tags = this.tagMap(idChunk);
      const variants = this.variantsForWorks(idChunk);
      for (const raw of rows) {
        const id = workRowIdOf(raw);
        try {
          details.set(id, {
            row: parseStoredWorkDetailRow(raw, tags.get(id) ?? []),
            rawVariants: variants.get(id) ?? [],
          });
        } catch (error) {
          if (!(error instanceof PersistentDataError)) throw error;
          skipped.push({ workId: id, reason: error.message });
        }
      }
    }
    return { details, skipped };
  }

  /** エクスポート用。全作品の要約を作る。診断・タグ prefix 候補・スキャン完了は専用の軽いクエリを使う */
  listSummaries(): ListSummariesResult {
    return withNormalizeTagBatchCache(() => {
      const rows = this.db.sqlite.query(WORK_LIST_SELECT).all();
      const tagsByWork = this.tagMap();
      const summaries: ListSummariesResult["summaries"] = [];
      const skipped: ListSummariesResult["skipped"] = this.listDataIntegritySkips();
      for (const raw of rows) {
        const id = workRowIdOf(raw);
        try {
          summaries.push(toWorkSummary(parseStoredWorkRow(raw, tagsByWork.get(id) ?? [])));
        } catch (error) {
          if (error instanceof PersistentDataError) {
            skipped.push({ workId: id, reason: error.message });
            continue;
          }
          throw error;
        }
      }
      return { summaries, skipped };
    });
  }

  /** タグ prefix 候補の集計用。不整合の作品を除いた、作品ごとのタグ */
  listWorkTagSets(): Array<{ tags: string[] }> {
    const byWork = groupTagNamesByWork(
      this.db.sqlite
        .query(
          `SELECT works.id AS workId, tags.name AS name
           ${WORKS_QUERY_FROM}
           INNER JOIN main.work_tags AS work_tags ON work_tags.work_id = works.id
           INNER JOIN main.tags AS tags ON tags.id = work_tags.tag_id
           ORDER BY works.id, work_tags.position, tags.id`,
        )
        .all(),
    );
    return [...byWork.values()].map((names) => ({
      tags: names.filter((name): name is string => typeof name === "string"),
    }));
  }

  /** スキャン完了時のサムネイルキャッシュGC用。カバーの列だけを読み、ファイルは見ない */
  listCoverSnapshotInput(): CoverSnapshotInput {
    const works = coverSnapshotRowsSchema.parse(
      this.db.sqlite
        .query(
          `SELECT works.id AS id, works.cover_image AS coverImage,
                  works.cover_width AS coverWidth, works.cover_height AS coverHeight,
                  works.cover_source_size AS sourceSize, works.cover_source_mtime_ms AS sourceMtimeMs
           ${WORKS_QUERY_FROM}`,
        )
        .all(),
    );
    return { works, skipped: this.listDataIntegritySkips() };
  }

  listFsWorkRefs(directoryPath: string): Array<{ id: string; physicalPath: string }> {
    const descendantPrefix = likeDescendantsPrefix(directoryPath);
    return this.db.sqlite
      .query(
        `SELECT works.id AS id, works.physical_path AS physicalPath
         FROM main.works
         INNER JOIN user.work_states ON work_states.work_id = works.id
         WHERE works.physical_path = ?
            OR ? LIKE ${likeStrictDescendantPrefixSql("works.physical_path")}${SQL_LIKE_ESCAPE_CLAUSE}
            OR works.physical_path LIKE ?${SQL_LIKE_ESCAPE_CLAUSE}
         ORDER BY works.rowid ASC`,
      )
      .all(directoryPath, directoryPath, sep, sep, descendantPrefix) as Array<{
      id: string;
      physicalPath: string;
    }>;
  }

  listDescendantWorkRefs(
    parentPath: string,
  ): Array<{ id: string; physicalPath: string; metaPath: string }> {
    const descendantPrefix = likeDescendantsPrefix(parentPath);
    return this.db.sqlite
      .query(
        `SELECT works.id AS id, works.physical_path AS physicalPath, works.meta_path AS metaPath
         FROM main.works
         INNER JOIN user.work_states ON work_states.work_id = works.id
         WHERE works.physical_path != ?
           AND works.physical_path LIKE ?${SQL_LIKE_ESCAPE_CLAUSE}
         ORDER BY works.rowid ASC`,
      )
      .all(parentPath, descendantPrefix) as Array<{
      id: string;
      physicalPath: string;
      metaPath: string;
    }>;
  }

  /** 条件の木に一致する作品の一覧（ADR-0040）。seed は呼び出し側が渡し、ここでは発行しない */
  queryWorksByCondition(query: ConditionWorksQuery, root: string, ctx: EvalContext): WorksPage {
    return this.runWorksQuery(
      {
        ...this.worksWhere(query, ctx),
        order: worksOrderOf(query.sort, query.seed),
        page: query.page,
        limit: query.limit,
      },
      root,
    );
  }

  private worksWhere(
    query: ConditionWorkIdsQuery,
    ctx: EvalContext,
  ): { whereSql: string; bindings: Array<string | number> } {
    const compiled = compileCondition(query.condition, ctx);
    const conditions = [compiled.sql];
    const bindings: Array<string | number> = [...compiled.bindings];
    if (query.ids !== undefined) {
      conditions.push("works.id IN (SELECT value FROM json_each(?))");
      bindings.push(JSON.stringify(query.ids));
    }
    return { whereSql: `WHERE ${conditions.join(" AND ")}`, bindings };
  }

  /**
   * 作品一覧と同じ条件・並び・同じ作品の集合（WORKS_QUERY_FROM）の作品IDと、そのうちお気に入りの作品ID。
   * 作品の DTO は組み立てず、ID・お気に入り・パスの列だけを読む。root の外を指す作品は一覧と同じく外す
   */
  queryWorkIdsByCondition(
    query: ConditionWorkIdsQuery,
    root: string,
    ctx: EvalContext,
  ): WorkIdsResponse {
    const { whereSql, bindings } = this.worksWhere(query, ctx);
    const order = worksOrderOf(query.sort, query.seed);
    const rows = workIdRowsSchema.parse(
      this.db.sqlite
        .query(
          `SELECT works.id AS id, work_states.bookmarked AS bookmarked, works.physical_path AS physicalPath ${WORKS_QUERY_FROM} ${whereSql}${
            order.sort === "random" ? "" : ` ORDER BY ${worksOrderSql(order.sort)}`
          }`,
        )
        .all(...bindings),
    );
    const ordered = (
      order.sort === "random" ? sortByRandomOrder(rows, order.seed, (row) => row.id) : rows
    ).filter((row) => relativeWithinRoot(row.physicalPath, root) !== null);
    return {
      ids: ordered.map((row) => row.id),
      bookmarkedIds: ordered.filter((row) => row.bookmarked !== 0).map((row) => row.id),
    };
  }

  /** 対象の作品のうち、タグごとに付いている作品数 */
  countTagsOfWorks(workIds: string[]): Record<string, number> {
    const counts = new Map<string, number>();
    for (const idsChunk of chunk(workIds, SQLITE_IN_CHUNK_SIZE)) {
      const rows = this.db.sqlite
        .query(
          `SELECT tags.name AS name, COUNT(*) AS count
           FROM main.work_tags AS work_tags
           INNER JOIN main.tags AS tags ON tags.id = work_tags.tag_id
           WHERE work_tags.work_id IN (${inClausePlaceholders(idsChunk.length)})
           GROUP BY tags.id`,
        )
        .all(...idsChunk) as Array<{ name: string; count: number }>;
      for (const row of rows) counts.set(row.name, (counts.get(row.name) ?? 0) + row.count);
    }
    return Object.fromEntries(counts);
  }

  private runWorksQuery(
    run: {
      whereSql: string;
      bindings: Array<string | number>;
      order: WorksOrder;
      page: number;
      limit: number;
    },
    root: string,
  ): WorksPage {
    const { whereSql, bindings, order, page, limit } = run;
    return this.db.transaction(() => {
      const statsRow = this.db.sqlite
        .query(`
          SELECT
            COUNT(*) AS total,
            COALESCE(SUM(works.track_count), 0) AS trackCount,
            COALESCE(SUM(works.total_duration_sec), 0) AS durationSec
          ${WORKS_QUERY_FROM} ${whereSql}
        `)
        .get(...bindings) as { total: number; trackCount: number; durationSec: number };

      const offset = (page - 1) * limit;
      const rows =
        order.sort === "random"
          ? this.queryRandomOrderedRows(whereSql, bindings, order.seed, limit, offset)
          : this.db.sqlite
              .query(`
        ${WORK_LIST_SELECT}
        ${whereSql}
        ORDER BY ${worksOrderSql(order.sort)}
        LIMIT ? OFFSET ?
      `)
              .all(...bindings, limit, offset);
      const { items, skipped } = this.mapWorkListRows(rows, root);
      logDataIntegritySkips(queryWorksLogger, "query-works", skipped);
      const stats = { trackCount: statsRow.trackCount, durationSec: statsRow.durationSec };
      return { items, total: statsRow.total, stats };
    });
  }

  /** ランダム順はキーをアプリ側で計算する。絞り込み後の ID だけを並べ替え、そのページ分の行を読む */
  private queryRandomOrderedRows(
    whereSql: string,
    bindings: Array<string | number>,
    seed: number,
    limit: number,
    offset: number,
  ): unknown[] {
    const ids = sortByRandomOrder(
      (
        this.db.sqlite
          .query(`SELECT works.id AS id ${WORKS_QUERY_FROM} ${whereSql}`)
          .all(...bindings) as Array<{ id: string }>
      ).map((row) => row.id),
      seed,
      (id) => id,
    ).slice(offset, offset + limit);
    if (ids.length === 0) return [];
    const rows = this.db.sqlite
      .query(`${WORK_LIST_SELECT} WHERE works.id IN (SELECT value FROM json_each(?))`)
      .all(JSON.stringify(ids));
    const position = new Map(ids.map((id, index) => [id, index]));
    return rows.sort((a, b) => position.get(workRowIdOf(a))! - position.get(workRowIdOf(b))!);
  }

  /** 一覧の行を作品に変換する。保存された値を読めない作品は skipped に分ける。行の検証は行スキーマの1回だけ */
  private mapWorkListRows(
    rows: unknown[],
    root: string,
  ): { items: WorksPage["items"]; skipped: ListSummariesResult["skipped"] } {
    return withNormalizeTagBatchCache(() => {
      const tagsByWork = this.tagMap(rows.map(workRowIdOf));
      const items: WorksPage["items"] = [];
      const skipped: ListSummariesResult["skipped"] = [];
      for (const raw of rows) {
        const id = workRowIdOf(raw);
        try {
          items.push(toWorkListItem(parseStoredWorkRow(raw, tagsByWork.get(id) ?? []), root));
        } catch (error) {
          if (error instanceof PersistentDataError) {
            skipped.push({ workId: id, reason: error.message });
            continue;
          }
          throw error;
        }
      }
      return { items, skipped };
    });
  }

  /** 保存された値を読めず、作品一覧・スマートフォルダー・エクスポートから外れる作品（works.integrity_error） */
  listDataIntegritySkips(workIds?: string[]): ListSummariesResult["skipped"] {
    const sql =
      "SELECT id AS workId, integrity_error AS reason FROM main.works WHERE integrity_error IS NOT NULL";
    return integritySkipRowsSchema.parse(
      workIds === undefined
        ? this.db.sqlite.query(`${sql} ORDER BY rowid`).all()
        : chunk(workIds, SQLITE_IN_CHUNK_SIZE).flatMap((idsChunk) =>
            this.db.sqlite
              .query(`${sql} AND id IN (${inClausePlaceholders(idsChunk.length)}) ORDER BY rowid`)
              .all(...idsChunk),
          ),
    );
  }

  /** 状態が missing の作品。ライブラリのエラー表示の「行方不明」と同じ集合 */
  listMissingWorks(root: string): MissingWork[] {
    const rows = this.db.sqlite
      .query(
        `SELECT works.id AS workId, works.title AS title, works.physical_path AS physicalPath
         ${WORKS_QUERY_FROM}
         WHERE works.status = 'missing'
         ORDER BY works.title, works.id`,
      )
      .all() as Array<{ workId: string; title: string; physicalPath: string }>;
    return rows.map((row) => ({
      workId: row.workId,
      title: row.title,
      previousPath: previousPathOf(root, row.physicalPath),
    }));
  }

  /** 保存値の検証を通さずに読む作品名と作品情報ファイルのパス。文字列でない値は null */
  getWorkIdentities(
    workIds: string[],
  ): Map<string, { title: string | null; metaPath: string | null }> {
    const identities = new Map<string, { title: string | null; metaPath: string | null }>();
    for (const idsChunk of chunk(workIds, SQLITE_IN_CHUNK_SIZE)) {
      const rows = this.db.sqlite
        .query(
          `SELECT id, title, meta_path AS metaPath FROM main.works WHERE id IN (${inClausePlaceholders(idsChunk.length)})`,
        )
        .all(...idsChunk) as Array<{ id: string; title: unknown; metaPath: unknown }>;
      for (const row of rows) {
        identities.set(row.id, {
          title: typeof row.title === "string" ? row.title : null,
          metaPath: typeof row.metaPath === "string" ? row.metaPath : null,
        });
      }
    }
    return identities;
  }

  /** DLsite連携のRJコードが一致する作品のID。投影更新の対象を引く */
  listWorkIdsByRjCode(productCode: string): string[] {
    const rows = this.db.sqlite
      .query(
        `SELECT work_id AS workId FROM main.work_dlsite
         WHERE upper(json_extract(state_json, '$.rjCode')) = ?`,
      )
      .all(canonicalDlsiteProductCode(productCode)) as Array<{ workId: string }>;
    return rows.map((row) => row.workId);
  }

  /** 行方不明（missing）でRJコードを持つ作品。候補に「同じRJコードの行方不明の作品」を付記するために引く */
  listMissingWorksWithRjCode(root: string): Array<MissingWork & { rjCode: string }> {
    const rows = this.db.sqlite
      .query(
        `SELECT upper(json_extract(work_dlsite.state_json, '$.rjCode')) AS rjCode,
                works.id AS workId, works.title AS title, works.physical_path AS physicalPath
         ${WORKS_QUERY_FROM}
         INNER JOIN main.work_dlsite AS work_dlsite ON work_dlsite.work_id = works.id
         WHERE works.status = 'missing'
           AND json_extract(work_dlsite.state_json, '$.rjCode') IS NOT NULL
           AND json_extract(work_dlsite.state_json, '$.rjCode') != ''
         ORDER BY works.title, works.id`,
      )
      .all() as Array<{ rjCode: string; workId: string; title: string; physicalPath: string }>;
    return rows.map(({ physicalPath, ...row }) => ({
      ...row,
      previousPath: previousPathOf(root, physicalPath),
    }));
  }

  getAllScanWorkStates() {
    return getAllScanWorkStatesFromDb(this.db);
  }

  getScanWorkStates(ids: readonly string[]) {
    return getScanWorkStatesFromDb(this.db, ids);
  }

  fetchProbeCache(paths: string[]): Map<string, ProbeCacheEntry> {
    return fetchProbeCacheFromDb(this.db, paths);
  }

  /** 条件の木に一致する作品を、グループ分けの値ごとに集計する（ADR-0040） */
  groupWorksByCondition(query: ConditionGroupQuery, ctx: EvalContext): GroupValueItem[] {
    const compiled = compileCondition(query.condition, ctx);
    return this.groupValueItems(
      query.groupBy,
      query.groupSort,
      [compiled.sql],
      compiled.bindings,
      ctx.timeZone,
    );
  }

  /** 条件に一致する作品のタグから、パスごとの作品数を求める */
  groupPathCountsByCondition(query: ConditionGroupQuery, ctx: EvalContext): PathCount[] {
    const compiled = compileCondition(query.condition, ctx);
    return this.pathCounts(compiled.sql, compiled.bindings);
  }

  /** 畳んだパス（`cv`）の配下のタグが1つでもあるか。tags.search_key の前方一致（`cv/`） */
  hasTagUnder(foldedPath: string): boolean {
    // `/` の次の文字 `0` までが、`<パス>/` で始まる文字列の範囲
    return (
      this.db.sqlite
        .query("SELECT 1 FROM main.tags WHERE search_key >= ? AND search_key < ? LIMIT 1")
        .get(`${foldedPath}/`, `${foldedPath}0`) !== null
    );
  }

  /** 全作品のパスごとの作品数（パレットの under）。条件つきの数え方と同じ定義 */
  pathCountsOfAllWorks(): PathCount[] {
    return this.pathCounts("1 = 1", []);
  }

  private pathCounts(whereSql: string, bindings: Array<string | number>): PathCount[] {
    const rows = this.db.sqlite
      .query(
        `SELECT works.id AS workId, tags.name AS name
         ${WORKS_QUERY_FROM}
         INNER JOIN main.work_tags AS work_tags ON work_tags.work_id = works.id
         INNER JOIN main.tags AS tags ON tags.id = work_tags.tag_id
         WHERE ${whereSql}`,
      )
      .all(...bindings) as Array<{ workId: string; name: string }>;
    const tagsByWork = new Map<string, string[]>();
    for (const { workId, name } of rows) {
      const tags = tagsByWork.get(workId);
      if (tags) tags.push(name);
      else tagsByWork.set(workId, [name]);
    }
    return buildPathCounts(tagsByWork.values());
  }

  /**
   * パレットの候補。タグは部分一致（tags.search_key）で全作品での件数の多い順・同数は名前のバイト順、作品は RJ の完全一致 → タイトルの前方一致 → 部分一致の順位をつけて
   * 順位・タイトルのキー・id の順に並べる（どちらも上限5件。core/libraryLookup の定義と同じ）
   */
  lookupTagsAndWorks(keys: LookupKeys): Pick<LibraryLookupResponse, "tags" | "works"> {
    const tags = this.db.sqlite
      .query(
        `SELECT matched.name AS tag, COUNT(*) AS count
         /* マッチしたタグから先に絞って work_tags を引き、作品の集合は WORKS_QUERY_FROM（件数の母集団の定義）で1件ずつ確かめる */
         FROM (SELECT id, name FROM main.tags WHERE instr(search_key, ?) > 0) AS matched
         CROSS JOIN main.work_tags AS work_tags ON work_tags.tag_id = matched.id
         WHERE EXISTS (
           SELECT 1 ${WORKS_QUERY_FROM} WHERE works.id = work_tags.work_id
         )
         GROUP BY matched.id
         ORDER BY count DESC, matched.name COLLATE BINARY ASC
         LIMIT ${LIBRARY_LOOKUP_LIMIT}`,
      )
      .all(keys.key) as Array<{ tag: NormalizedTag; count: number }>;
    const works = this.db.sqlite
      .query(
        `SELECT id, title, rjCode FROM (
           SELECT works.id AS id, works.title AS title, works.title_sort_key AS titleKey,
                  json_extract(lookup_dlsite.state_json, '$.rjCode') AS rjCode,
                  CASE
                    WHEN ?1 IS NOT NULL AND ${rjCodeNormalizedSql("lookup_dlsite")} = ?1 THEN 0
                    WHEN instr(works.title_sort_key, ?2) = 1 THEN 1
                    WHEN instr(works.title_sort_key, ?2) > 0 THEN 2
                  END AS rank
           ${WORKS_QUERY_FROM}
           LEFT JOIN main.work_dlsite AS lookup_dlsite ON lookup_dlsite.work_id = works.id
         )
         WHERE rank IS NOT NULL
         ORDER BY rank, titleKey COLLATE BINARY ASC, id COLLATE BINARY ASC
         LIMIT ${LIBRARY_LOOKUP_LIMIT}`,
      )
      .all(keys.rj, keys.key) as Array<{ id: string; title: string; rjCode: string | null }>;
    return { tags, works };
  }

  /** 条件ごとの一致件数を1回の走査で数える。入力と同じ順で返す */
  countByConditions(conditions: Condition[], ctx: EvalContext): number[] {
    if (conditions.length === 0) return [];
    const compiled = conditions.map((condition) => compileCondition(condition, ctx));
    const columns = compiled.map((c, index) => `COALESCE(SUM(${c.sql}), 0) AS c${index}`);
    const row = this.db.sqlite
      .query(`SELECT ${columns.join(", ")} ${WORKS_QUERY_FROM}`)
      .get(...compiled.flatMap((c) => c.bindings)) as Record<string, number>;
    return compiled.map((_, index) => row[`c${index}`]!);
  }

  /** 追加年の CASE 式。ライブラリ全体の最古〜最新の追加日から年の境を作る。作品が無ければ null */
  private addedYearCase(timeZone: string): { sql: string; bindings: string[] } | null {
    const range = this.db.sqlite
      .query(
        `SELECT MIN(work_states.added_at) AS minAddedAt, MAX(work_states.added_at) AS maxAddedAt ${WORKS_QUERY_FROM}`,
      )
      .get() as { minAddedAt: string | null; maxAddedAt: string | null };
    if (range.minAddedAt === null || range.maxAddedAt === null) return null;
    const buckets = yearBuckets(range.minAddedAt, range.maxAddedAt, timeZone);
    const [oldest, ...newer] = buckets;
    if (oldest === undefined) return null;
    const latestFirst = newer.reverse();
    if (latestFirst.length === 0) return { sql: "?", bindings: [oldest.year] };
    return {
      sql: `CASE ${latestFirst.map(() => "WHEN work_states.added_at >= ? THEN ?").join(" ")} ELSE ? END`,
      bindings: [...latestFirst.flatMap((b) => [b.startIso, b.year]), oldest.year],
    };
  }

  private groupValueItems(
    groupBy: GroupBy,
    groupSort: GroupSortId,
    conditions: string[],
    bindings: Array<string | number>,
    timeZone: string,
  ): GroupValueItem[] {
    const filterWhere = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    let rows: unknown[];

    if (groupBy.kind === "addedYear") {
      const year = this.addedYearCase(timeZone);
      if (year === null) return [];
      rows = this.db.sqlite
        .query(
          groupValueSql(
            `
            SELECT year_of.value AS value, year_of.work_id AS work_id,
                   year_of.added_at AS added_at, year_of.last_played_at AS last_played_at,
                   year_of.duration_sec AS duration_sec, year_of.cover_image AS cover_image,
                   year_of.cover_width AS cover_width, year_of.cover_height AS cover_height,
                   year_of.value AS sort_key
            FROM (
              SELECT ${year.sql} AS value,
                     works.id AS work_id,
                   work_states.added_at AS added_at,
                   work_states.last_played_at AS last_played_at,
                   works.total_duration_sec AS duration_sec,
                   works.cover_image AS cover_image,
                   works.cover_width AS cover_width,
                     works.cover_height AS cover_height
              ${WORKS_QUERY_FROM}
              ${filterWhere}
            ) AS year_of
          `,
            groupSort,
          ),
        )
        .all(...year.bindings, ...bindings);
    } else if (groupBy.kind === "tag") {
      rows = this.db.sqlite
        .query(
          groupValueSql(
            `
            SELECT tags.name AS value,
                   works.id AS work_id,
                   work_states.added_at AS added_at,
                   work_states.last_played_at AS last_played_at,
                   works.total_duration_sec AS duration_sec,
                   works.cover_image AS cover_image,
                   works.cover_width AS cover_width,
                   works.cover_height AS cover_height,
                   tags.search_key AS sort_key
            ${WORKS_QUERY_FROM}
            INNER JOIN main.work_tags AS work_tags ON work_tags.work_id = works.id
            INNER JOIN main.tags AS tags ON tags.id = work_tags.tag_id
            ${filterWhere}
          `,
            groupSort,
          ),
        )
        .all(...bindings);
    } else {
      const prefixConditions = [
        "substr(tags.name, 1, instr(tags.name, '/') - 1) = ?",
        ...conditions,
      ];
      rows = this.db.sqlite
        .query(
          groupValueSql(
            `
            SELECT substr(tags.name, instr(tags.name, '/') + 1) AS value,
                   works.id AS work_id,
                   work_states.added_at AS added_at,
                   work_states.last_played_at AS last_played_at,
                   works.total_duration_sec AS duration_sec,
                   works.cover_image AS cover_image,
                   works.cover_width AS cover_width,
                   works.cover_height AS cover_height,
                   tags.value_sort_key AS sort_key
            ${WORKS_QUERY_FROM}
            INNER JOIN main.work_tags AS work_tags ON work_tags.work_id = works.id
            INNER JOIN main.tags AS tags ON tags.id = work_tags.tag_id
            WHERE ${prefixConditions.join(" AND ")}
          `,
            groupSort,
          ),
        )
        .all(groupBy.prefix, ...bindings);
    }

    const parsed = groupValueRowsSchema.parse(rows);
    const sources = this.coverSources(parsed.flatMap((row) => row.coversJson.map((c) => c.workId)));
    return parsed.map((row) => ({
      value: row.value,
      sortKey: row.sortKey,
      lastAddedAt: row.lastAddedAt,
      lastPlayedAt: row.lastPlayedAt,
      count: row.count,
      durationSec: row.durationSec,
      covers: row.coversJson.flatMap((cover) => {
        const source = sources.get(cover.workId);
        return source === undefined
          ? []
          : [{ ...cover, version: deriveCoverVersion(cover.workId, undefined, source) }];
      }),
    }));
  }

  /** 代表カバーの元ファイルの stat。JSON を経由すると REAL が丸められるため、列から直接読む */
  private coverSources(workIds: string[]): Map<string, { size: number; mtimeMs: number }> {
    const sources = new Map<string, { size: number; mtimeMs: number }>();
    for (const idsChunk of chunk([...new Set(workIds)], SQLITE_IN_CHUNK_SIZE)) {
      const rows = coverSourceRowsSchema.parse(
        this.db.sqlite
          .query(
            `SELECT id, cover_source_size AS size, cover_source_mtime_ms AS mtimeMs
             FROM main.works
             WHERE id IN (${inClausePlaceholders(idsChunk.length)})
               AND cover_source_size IS NOT NULL AND cover_source_mtime_ms IS NOT NULL`,
          )
          .all(...idsChunk),
      );
      for (const row of rows) sources.set(row.id, { size: row.size, mtimeMs: row.mtimeMs });
    }
    return sources;
  }

  getCoverLocation(id: string) {
    return getCoverLocationFromDb(this.db, id);
  }

  getWorkPlacement(id: string) {
    return getWorkPlacementFromDb(this.db, id);
  }

  hasTrackFile(workId: string, file: string): boolean {
    return hasTrackFileFromDb(this.db, workId, file);
  }

  getWorkByPhysicalPathSync(physicalPath: string): { id: string } | null {
    const row = this.db.catalog
      .select({ id: works.id })
      .from(works)
      .where(eq(works.physicalPath, physicalPath))
      .get();
    return row ?? null;
  }

  listWorkPhysicalPaths(): Set<string> {
    const rows = this.db.catalog.select({ physicalPath: works.physicalPath }).from(works).all();
    return new Set(rows.map((row) => row.physicalPath));
  }

  getWorkStatuses(ids: readonly string[]): Map<string, Work["status"]> {
    return new Map(
      chunk([...ids], SQLITE_IN_CHUNK_SIZE).flatMap((idsChunk) =>
        (
          this.db.sqlite
            .query(
              `SELECT id, status FROM main.works WHERE id IN (${inClausePlaceholders(idsChunk.length)})`,
            )
            .all(...idsChunk) as Array<{ id: string; status: Work["status"] }>
        ).map((row) => [row.id, row.status] as const),
      ),
    );
  }

  countWorksByStatus(status: Work["status"]): number {
    const row = this.db.sqlite
      .query(`SELECT COUNT(*) AS count ${WORKS_QUERY_FROM} WHERE works.status = ?`)
      .get(status) as { count: number };
    return row.count;
  }

  listWorkIdsByStatus(status: Work["status"]): string[] {
    return (
      this.db.sqlite
        .query(`SELECT works.id AS id ${WORKS_QUERY_FROM} WHERE works.status = ?`)
        .all(status) as Array<{
        id: string;
      }>
    ).map((row) => row.id);
  }

  listAllTagNames(): string[] {
    return tagNameRowsSchema
      .parse(
        this.db.sqlite
          .query(
            `SELECT DISTINCT tags.name AS name
             ${WORKS_QUERY_FROM}
             INNER JOIN main.work_tags AS work_tags ON work_tags.work_id = works.id
             INNER JOIN main.tags AS tags ON tags.id = work_tags.tag_id
             ORDER BY tags.name`,
          )
          .all(),
      )
      .flatMap((row) => (typeof row.name === "string" ? [row.name] : []));
  }
}

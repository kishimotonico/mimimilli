import { check, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

/** Work UUID に紐づく、再スキャンでは復元できない状態。DB間外部キーは置かない。 */
export const workStates = sqliteTable("work_states", {
  workId: text("work_id").primaryKey(),
  addedAt: text("added_at").notNull(),
  bookmarked: integer("bookmarked", { mode: "boolean" }).notNull().default(false),
  lastPlayedAt: text("last_played_at"),
  lastCompletedAt: text("last_completed_at"),
  resumeVariantId: text("resume_variant_id"),
  resumeTrackId: text("resume_track_id"),
  resumeOffsetSec: real("resume_offset_sec"),
  /** 続きからを最後に決めた出来事の時刻。聴了で消したときも進む。null はどの時刻より古い */
  resumeRecordedAt: text("resume_recorded_at"),
});

/** タグ prefix 定義。id は登録順の安定化用（同順位のタイブレーク）、表示順は sortOrder。
 *  APIのキーは prefix。 */
export const tagPrefixes = sqliteTable("tag_prefixes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  prefix: text("prefix").notNull().unique(),
  label: text("label").notNull(),
  color: text("color"),
  protected: integer("protected", { mode: "boolean" }).notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
});

/** userに分類済みのキーだけを保存するKV。 */
export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value"),
});

/** 検索条件の保存（ADR-0049）。query_json は LibraryQuery、sort の null は既定なし（sort_fixed が 1 なら sort は非 null）、
 *  group_by_json の null はグループ分けなし。group_sort はグループ分けがあるときだけ値を持つ。並びは position の昇順 */
export const smartFolders = sqliteTable(
  "smart_folders",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    queryJson: text("query_json").notNull(),
    sort: text("sort"),
    sortFixed: integer("sort_fixed").notNull().default(0),
    groupByJson: text("group_by_json"),
    groupSort: text("group_sort"),
    position: integer("position").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    check(
      "smart_folders_sort_fixed_needs_sort",
      sql`${table.sortFixed} = 0 OR ${table.sort} IS NOT NULL`,
    ),
  ],
);

/** ユーザーが未登録候補として再表示しないよう指定したroot相対パス。 */
export const scanCandidateExclusions = sqliteTable("scan_candidate_exclusions", {
  path: text("path").primaryKey(),
});

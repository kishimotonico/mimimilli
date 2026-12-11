import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

/** `mimimilli.json` とファイル走査から再構築できる作品カタログ。 */
export const works = sqliteTable(
  "works",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    titleSortKey: text("title_sort_key").notNull(),
    coverImage: text("cover_image"),
    /** カバーの表示ピクセル寸法（EXIF回転後・マルチページは先頭ページ）。両NULL＝未計測/カバー無し。 */
    coverWidth: integer("cover_width"),
    coverHeight: integer("cover_height"),
    /** 寸法を測ったときのカバー元ファイルの size / mtime（stat の生 mtimeMs）。版の導出元。寸法と同時に NULL/非 NULL。 */
    coverSourceSize: integer("cover_source_size"),
    coverSourceMtimeMs: real("cover_source_mtime_ms"),
    defaultVariantId: text("default_variant_id"),
    createdAt: text("created_at"),
    status: text("status").notNull(),
    physicalPath: text("physical_path").notNull(),
    /** スキャン時に確定したメタファイルの絶対パス（書き戻し先の正本） */
    metaPath: text("meta_path").notNull(),
    /** デフォルトバージョンの合計秒数。未解決トラックを1件でも含む場合はNULL（未知。0では埋めない）。 */
    totalDurationSec: real("total_duration_sec"),
    /** デフォルトバージョンのトラック数。upsert時に維持する。 */
    trackCount: integer("track_count").notNull().default(0),
    sourceRevision: text("source_revision"),
    projectionRevision: text("projection_revision"),
    mediaRevision: text("media_revision"),
    verificationStatus: text("verification_status").notNull().default("verified"),
    errorMessage: text("error_message"),
    urlsJson: text("urls_json").notNull(),
    /** 作品の保存値（works 行・tags・work_dlsite・user の work_states の列）が読めない理由。NULL なら読める。投影・スキャン世代・DLsite 状態・総時間を書く経路が検証して書く。 */
    integrityError: text("integrity_error"),
  },
  (table) => [
    index("idx_works_physical_path").on(table.physicalPath),
    index("idx_works_title_sort_key").on(table.titleSortKey, table.id),
    // 寸法と元ファイルの size / mtime は全部NULL、または全部非NULL（寸法は正の整数）のみ許可する。
    check(
      "cover_dimensions_valid",
      sql`(${table.coverWidth} IS NULL AND ${table.coverHeight} IS NULL AND ${table.coverSourceSize} IS NULL AND ${table.coverSourceMtimeMs} IS NULL) OR (typeof(${table.coverWidth}) = 'integer' AND typeof(${table.coverHeight}) = 'integer' AND ${table.coverWidth} > 0 AND ${table.coverHeight} > 0 AND typeof(${table.coverSourceSize}) = 'integer' AND typeof(${table.coverSourceMtimeMs}) IN ('integer', 'real'))`,
    ),
  ],
);

export const variants = sqliteTable(
  "variants",
  {
    id: text("id").notNull(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    name: text("name").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workId, table.id] }),
    index("idx_variants_work_position").on(table.workId, table.position),
    index("idx_variants_work_name").on(table.workId, table.name),
  ],
);

export const tracks = sqliteTable(
  "tracks",
  {
    id: text("id").notNull(),
    variantId: text("variant_id").notNull(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    file: text("file").notNull(),
    start: real("start"),
    end: real("end"),
  },
  (table) => [
    primaryKey({ columns: [table.workId, table.variantId, table.id] }),
    foreignKey({
      columns: [table.workId, table.variantId],
      foreignColumns: [variants.workId, variants.id],
    }).onDelete("cascade"),
    index("idx_tracks_variant_position").on(table.workId, table.variantId, table.position),
    uniqueIndex("uq_tracks_work_id").on(table.workId, table.id),
  ],
);

export const tags = sqliteTable("tags", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  searchKey: text("search_key").notNull(),
  valueSortKey: text("value_sort_key").notNull(),
});

export const workTags = sqliteTable(
  "work_tags",
  {
    workId: text("work_id").notNull(),
    tagId: integer("tag_id").notNull(),
    position: integer("position").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.workId, table.tagId] }),
    index("idx_work_tags_tag").on(table.tagId),
  ],
);

export const workDlsite = sqliteTable("work_dlsite", {
  workId: text("work_id").primaryKey(),
  stateJson: text("state_json").notNull(),
});

/** 再スキャンで更新できる運用状態。user の汎用設定とは分ける。 */
export const scanState = sqliteTable("scan_state", {
  key: text("key").primaryKey(),
  value: text("value"),
});

/** mimimilli.json正本の Work ID が複数の場所で見つかったときの再構築可能な診断投影。 */
export const identityConflicts = sqliteTable(
  "identity_conflicts",
  {
    workId: text("work_id").notNull(),
    path: text("path").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workId, table.path] }),
    index("idx_identity_conflicts_work_id").on(table.workId),
  ],
);

/** 読み取りまたは検証に失敗した mimimilli.json の再構築可能な診断投影。pathはroot相対のportable path。 */
export const invalidMetaFiles = sqliteTable("invalid_meta_files", {
  path: text("path").primaryKey(),
  message: text("message").notNull(),
});

/** スキャンで開けなかったフォルダーの再構築可能な診断投影。pathはroot相対のportable path。 */
export const unreadablePaths = sqliteTable("unreadable_paths", {
  path: text("path").primaryKey(),
});

/** 音声ファイル長のプローブ結果キャッシュ。durationSec は計測失敗時 NULL（未知。0 では埋めない）。 */
export const audioProbeCache = sqliteTable("audio_probe_cache", {
  path: text("path").primaryKey(),
  size: integer("size").notNull(),
  mtimeMs: integer("mtime_ms").notNull(),
  durationSec: real("duration_sec"),
});

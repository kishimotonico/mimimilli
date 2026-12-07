// スマートフォルダー（ADR-0040）: 保存形・行の検証・件数を出すかの判定。
// 既定テンプレートは smartFolderTemplates.ts、HTTP の要求スキーマは smartFolderRequests.ts。
import { z } from "zod";
import { groupBySchema, type GroupBy } from "./groupFilter.ts";
import { groupSortIdSchema, sortIdSchema } from "./library.ts";
import { isEmptyQuery, libraryQuerySchema, type LibraryQuery } from "./libraryQuery.ts";

// ── 保存形 ───────────────────────────────────────────────────

export const smartFolderNameSchema = z.string().trim().min(1);

export const smartFolderPositionSchema = z.number().int().nonnegative();

/** URL のパスに入るので、形式だけを検査する */
export const smartFolderIdSchema = z
  .string()
  .regex(/^[a-z0-9-]{1,64}$/, { message: "ID は半角小文字・数字・ハイフンの64文字までです" });

export const definitionShape = {
  name: smartFolderNameSchema,
  /** 検証を通して正規形にして返す検索条件 */
  query: libraryQuerySchema,
  /** 値を選んだ後（グループ分けなしは全体）の作品一覧の既定の並び。null は既定なし（今のソートを引き継ぐ）。fixed なら変えられない */
  sort: z.strictObject({ id: sortIdSchema, fixed: z.boolean() }).nullable(),
  groupBy: groupBySchema.nullable(),
  /** 値一覧の並び。グループ分けがあるときだけ必須で、「すべて」からの継承は無い */
  groupSort: groupSortIdSchema.nullable(),
};

const smartFolderDefinitionSchema = z.object(definitionShape);

/** 画面で編集する定義（ID と位置を除いた列） */
export type SmartFolderWrite = z.infer<typeof smartFolderDefinitionSchema>;

/** 一覧の1行。保存と同じ検証を通った行だけが載る */
export const smartFolderSchema = z.object({
  ...definitionShape,
  id: z.string(),
  position: smartFolderPositionSchema,
  createdAt: z.string(),
});
export type SmartFolder = z.infer<typeof smartFolderSchema>;

export const smartFolderListSchema = z.array(smartFolderSchema);

/** GET /smart-folders/counts。件数を出す行だけが載り、キーは行の ID */
export const smartFolderCountsSchema = z.record(z.string(), z.number().int().nonnegative());
export type SmartFolderCounts = z.infer<typeof smartFolderCountsSchema>;

/** 定義の5列だけを抜く。ID・位置・作成日時などの列は落ちる */
export function definitionOf(row: SmartFolderWrite): SmartFolderWrite {
  const { name, query, sort, groupBy, groupSort } = row;
  return { name, query, sort, groupBy, groupSort };
}

type SmartFolderRowFields = SmartFolderWrite & { id: string };

export interface SmartFolderViolation {
  /** 違反した列 */
  field: "name" | "query" | "sort" | "groupBy" | "groupSort";
  message: string;
}

/** 作成・更新・読み出しのいずれも、できあがる行をこの1関数で検証する。見るのはデータの不変条件だけ */
export function smartFolderViolation(row: SmartFolderRowFields): SmartFolderViolation | null {
  if (row.groupBy !== null && row.groupSort === null) {
    return { field: "groupSort", message: "グループ分けにはソートが要ります" };
  }
  if (row.groupBy === null && row.groupSort !== null) {
    return { field: "groupSort", message: "ソートはグループ分けがあるときだけ指定します" };
  }
  if (row.id === ALL_SMART_FOLDER_ID) {
    const all = `「${ALL_SMART_FOLDER_NAME}」`;
    if (row.name !== ALL_SMART_FOLDER_NAME) {
      return { field: "name", message: `${all}の名前は変えられません` };
    }
    if (!isEmptyQuery(row.query)) {
      return { field: "query", message: `${all}の条件は空のままにしてください` };
    }
    if (row.groupBy !== null) {
      return { field: "groupBy", message: `${all}にグループ分けは付けられません` };
    }
  }
  return null;
}

// ── 件数 ─────────────────────────────────────────────────────

type CountSubject = { query: LibraryQuery; groupBy: GroupBy | null };

/** 画面に件数を出すか。条件が空のもの・グループ分けありは出さない */
export function showsCount(folder: CountSubject): boolean {
  return !isEmptyQuery(folder.query) && folder.groupBy === null;
}

// ── 「すべて」 ───────────────────────────────────────────────

export const ALL_SMART_FOLDER_ID = "all";
export const ALL_SMART_FOLDER_NAME = "すべて";

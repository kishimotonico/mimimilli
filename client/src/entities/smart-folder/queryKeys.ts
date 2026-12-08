// 件数は定義の一覧のキーの下に置く。定義が変わったときは all() で件数も取り直し、
// 作品の状態が変わったときは counts() だけを取り直して定義の一覧を動かさない。
// 作品一覧・値一覧のキーは entities/library/queryKeys.ts。
export const SMART_FOLDER_QUERY_KEYS = {
  all: () => ["smartFolders"] as const,
  counts: () => ["smartFolders", "counts"] as const,
} as const;

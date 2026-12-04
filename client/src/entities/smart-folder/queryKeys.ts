// 件数は定義の一覧のキーの下に置く。定義が変わったときは all() で件数も取り直し、
// 作品の状態が変わったときは counts() だけを取り直して定義の一覧を動かさない。
// 作品一覧・値一覧はフォルダー ID を直後に置き、フォルダー単位で prefix 無効化できるようにする。
// params は結果を決める引数（条件・並び・シード・母集団）。変われば別クエリとして分離する。
export const SMART_FOLDER_QUERY_KEYS = {
  all: () => ["smartFolders"] as const,
  counts: () => ["smartFolders", "counts"] as const,
  allWorks: () => ["smartFolderWorks"] as const,
  folderWorks: (id: string) => ["smartFolderWorks", id] as const,
  works: (id: string, params: object = {}) => ["smartFolderWorks", id, params] as const,
  /** 作品一覧と同じ params の作品ID一覧。作品一覧のキーの末尾に "ids" を足した形で、作品一覧と同じ無効化の対象になる */
  workIds: (id: string, params: object) => ["smartFolderWorks", id, params, "ids"] as const,
  allGroups: () => ["smartFolderGroups"] as const,
  folderGroups: (id: string) => ["smartFolderGroups", id] as const,
  /** 同じフォルダー・同じグループ分けの値一覧すべて（母集団の違いを含む） */
  groupsOf: (id: string, groupByKey: string) => ["smartFolderGroups", id, groupByKey] as const,
  groups: (id: string, groupByKey: string, params: object = {}) =>
    ["smartFolderGroups", id, groupByKey, params] as const,
} as const;

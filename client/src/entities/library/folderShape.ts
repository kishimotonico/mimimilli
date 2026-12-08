// 定義の検索条件を、サイドバー・空状態・バナーが読む「形」に読み替える。アイコン・件数の赤丸・
// ドロップ先・お気に入りやエラーの案内は、すべてこの1か所の判定から導く。
import {
  isEmptyQuery,
  singleFieldOf,
  type LibraryQuery,
  type NormalizedTag,
} from "@mimimilli/shared";

export type FolderShape =
  /** どの欄も空（すべての作品） */
  | { kind: "all" }
  /** extra が無く、欄が1つだけ。お気に入り・エラーは「ある」の値のときだけ */
  | { kind: "single"; field: "bookmarked" | "error" | "lastPlayed" | "added" }
  /** 含むタグが1つだけ（パターンは含めない）。作品のドロップでそのタグを付けられる */
  | { kind: "tag"; tag: NormalizedTag }
  /** それ以外（extra があるとき、キーワード・長さ・複数の欄・除外を含む） */
  | { kind: "funnel" };

export function folderShape(query: LibraryQuery): FolderShape {
  if (isEmptyQuery(query)) return { kind: "all" };
  const field = singleFieldOf(query);
  switch (field) {
    case "bookmarked":
    case "error":
      return query[field] === true ? { kind: "single", field } : { kind: "funnel" };
    case "lastPlayed":
    case "added":
      return { kind: "single", field };
    case "tags": {
      const { all, none } = query.tags;
      const only = all[0];
      return all.length === 1 && none.length === 0 && only?.kind === "tag"
        ? { kind: "tag", tag: only.tag }
        : { kind: "funnel" };
    }
    default:
      return { kind: "funnel" };
  }
}

/** 条件が「エラー あり」だけ（件数の赤い丸・エラーの一括解除バナー・要対応からの導線） */
export function isErrorOnly(shape: FolderShape): boolean {
  return shape.kind === "single" && shape.field === "error";
}

/** 条件が「お気に入り」だけ（お気に入りの案内を出す） */
export function isFavoriteOnly(shape: FolderShape): boolean {
  return shape.kind === "single" && shape.field === "bookmarked";
}

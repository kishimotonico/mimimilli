// チップを足す操作が、定義の検索条件と組めるか。組めないときは、足さずに理由を返す。
import { ALL_SMART_FOLDER_ID, type NormalizedTag, type SmartFolder } from "@mimimilli/shared";
import { viewQuery } from "./libraryRequest";

interface ChipRoute {
  folderId: string;
  selectedTags: readonly NormalizedTag[];
  q: string;
}

/** 今の一覧にタグを足した検索条件が、正規形にできない理由。足せるなら null */
export function chipAddFailure(
  route: ChipRoute,
  folders: readonly SmartFolder[] | undefined,
  tag: NormalizedTag,
): string | null {
  const folder =
    folders?.find((item) => item.id === route.folderId) ??
    folders?.find((item) => item.id === ALL_SMART_FOLDER_ID);
  if (folder === undefined) return null;
  const result = viewQuery({
    query: folder.query,
    selectedTags: route.selectedTags.includes(tag)
      ? route.selectedTags
      : [...route.selectedTags, tag],
    q: route.q,
  });
  return result.ok ? null : result.message;
}

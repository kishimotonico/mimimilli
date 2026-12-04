import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import type { WorksPage } from "@mimimilli/shared";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";
import { folderWorksKey } from "./folderWorksRequest";

/**
 * 一覧から消える作品（複数なら先頭にある作品）の次（末尾なら前）の、消えない作品 ID。
 * 一覧のクエリのキャッシュから探す。キャッシュが無い・作品が見つからなければ null。
 */
export function neighborInCachedWorks(
  queryClient: QueryClient,
  view: ResolvedLibraryView | null,
  searchQuery: string,
  removed: string | readonly string[],
): string | null {
  if (view?.kind !== "works") return null;
  const data = queryClient.getQueryData<InfiniteData<WorksPage>>(folderWorksKey(view, searchQuery));
  const ids = data?.pages.flatMap((page) => page.items.map((item) => item.id)) ?? [];
  const removedIds = new Set(typeof removed === "string" ? [removed] : removed);
  const at = ids.findIndex((id) => removedIds.has(id));
  if (at < 0) return null;
  return (
    ids.slice(at + 1).find((id) => !removedIds.has(id)) ??
    ids
      .slice(0, at)
      .reverse()
      .find((id) => !removedIds.has(id)) ??
    null
  );
}

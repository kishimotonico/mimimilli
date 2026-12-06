import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";
import { useBookmarkWorkMutation } from "../../../entities/work/model/workMutations";
import { viewListScopeKey } from "./folderWorksRequest";
import { bookmarkActiveListHandler } from "./workPatchInvalidation";
import { useLibraryDebouncedSearchQuery } from "./useLibraryDebouncedSearchQuery";

/** 作品のブックマーク。表示中の一覧は画面側で揃え、その一覧の再取得を省く。
 *  view は一覧が揃うまで null（揃える一覧が無い） */
export function useLibraryBookmarkMutation(view: ResolvedLibraryView | null, searchQuery: string) {
  const debouncedSearchQuery = useLibraryDebouncedSearchQuery(
    searchQuery,
    view ? viewListScopeKey(view) : "",
  );
  return useBookmarkWorkMutation({
    activeList: view ? bookmarkActiveListHandler(view, debouncedSearchQuery) : null,
  });
}

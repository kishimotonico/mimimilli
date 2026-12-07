import type { ResolvedLibraryView } from "../resolveLibraryView";
import { useBookmarkWorkMutation } from "../../work/model/workMutations";
import { bookmarkActiveListHandler } from "./workPatchInvalidation";

/** 作品のブックマーク。表示中の一覧は画面側で揃え、その一覧の再取得を省く。
 *  view は一覧が揃うまで null（揃える一覧が無い） */
export function useLibraryBookmarkMutation(view: ResolvedLibraryView | null) {
  return useBookmarkWorkMutation({
    activeList: view ? bookmarkActiveListHandler(view) : null,
  });
}

// ブックマーク後に表示中の一覧をどう揃えるかは、表示中のスマートフォルダー・検索条件・並びを知るライブラリが決める。

import { usesBookmarkedQuery } from "@mimimilli/shared";
import type { ActiveListCacheHandler } from "../../work/model/workMutations";
import type { ResolvedLibraryView } from "../resolveLibraryView";
import { folderWorksKey } from "./folderWorksRequest";
import { patchBookmarkedInQueryCache } from "./workPatchListCache";

/** 今の検索条件がお気に入りに依存するときは所属が変わりうるので reset、
 *  それ以外は該当行だけ直接パッチする */
export function bookmarkActiveListHandler(
  view: ResolvedLibraryView,
): ActiveListCacheHandler | null {
  if (view.kind !== "works") return null;
  const queryKey = folderWorksKey(view);
  if (usesBookmarkedQuery(view.query)) {
    return {
      queryKey,
      apply: (queryClient) => queryClient.resetQueries({ queryKey, exact: true }),
    };
  }
  return {
    queryKey,
    apply: (queryClient, { workId, bookmarked }) =>
      patchBookmarkedInQueryCache(queryClient, queryKey, workId, bookmarked),
  };
}

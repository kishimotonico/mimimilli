import { queryOptions } from "@tanstack/react-query";
import {
  getSmartFolderCounts,
  getSmartFolderWorkIds,
  listSmartFolders,
  type SmartFolderWorkIdsParams,
} from "./api";
import { SMART_FOLDER_QUERY_KEYS } from "./queryKeys";

/** スマートフォルダーの定義の一覧（サーバーの順）。ライブラリのすべての前提になる */
export const smartFoldersQueryOptions = queryOptions({
  queryKey: SMART_FOLDER_QUERY_KEYS.all(),
  queryFn: ({ signal }) => listSmartFolders({ signal }),
});

/** 件数を出す行の件数（行の ID → 件数）。定義とは別に取り、作品の状態が変わったときはこちらだけを取り直す */
export const smartFolderCountsQueryOptions = queryOptions({
  queryKey: SMART_FOLDER_QUERY_KEYS.counts(),
  queryFn: ({ signal }) => getSmartFolderCounts({ signal }),
});

/** 作品一覧と同じ条件・並びの作品ID一覧。作品一覧と同じ無効化で取り直される */
export function smartFolderWorkIdsQueryOptions(folderId: string, params: SmartFolderWorkIdsParams) {
  return queryOptions({
    queryKey: SMART_FOLDER_QUERY_KEYS.workIds(folderId, params),
    queryFn: ({ signal }) => getSmartFolderWorkIds(folderId, params, { signal }),
  });
}

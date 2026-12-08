import { queryOptions } from "@tanstack/react-query";
import { getLibraryWorkIds, type LibrarySelection } from "./api";
import { LIBRARY_QUERY_KEYS } from "./queryKeys";

/** 作品一覧と同じ条件・並びの作品ID一覧。作品一覧と同じ無効化で取り直される */
export function libraryWorkIdsQueryOptions(selection: LibrarySelection) {
  return queryOptions({
    queryKey: LIBRARY_QUERY_KEYS.workIds(selection),
    queryFn: ({ signal }) => getLibraryWorkIds(selection, { signal }),
  });
}

// LibraryView が使う query 群・mutation 群の集約。
// コンポーネント側は返された view model を配線するだけにする。

import {
  infiniteQueryOptions,
  type InfiniteData,
  skipToken,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  useSuspenseInfiniteQuery,
} from "@tanstack/react-query";
import {
  WORKS_DEFAULT_PAGE_SIZE,
  type GroupValueItem,
  type WorkIdsResponse,
  type WorksPage,
} from "@mimimilli/shared";
import { getSmartFolderWorkIds, getSmartFolderWorks } from "../../../entities/smart-folder/api";
import { smartFolderWorkIdsQueryOptions } from "../../../entities/smart-folder/queryOptions";
import { SMART_FOLDER_QUERY_KEYS } from "../../../entities/smart-folder/queryKeys";
import { useTagPrefixes } from "../../../entities/tag/useTagPrefixes";
import { useDebouncedValue } from "../../../shared/lib/useDebouncedValue";
import { useBookmarkWorkMutation } from "../../../entities/work/model/workMutations";
import { missingWorksCountQueryOptions } from "../../../entities/work/missingWorksCountQueryOptions";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";
import type { WorksView } from "../../../entities/library/resolveLibraryView";
import { folderWorksKey, folderWorksParams, viewListScopeKey } from "./folderWorksRequest";
import { bookmarkActiveListHandler } from "./workPatchInvalidation";
import { useGroupValuesQuery } from "./useGroupValuesQuery";

/** 表示中の一覧の全件の作品IDと、そのうちお気に入りの作品ID */
export interface WorkIdsSource {
  /** 取り直しが済んだ結果。無効の間・取得中（無効化のあとの古い結果を含む）は undefined */
  data: WorkIdsResponse | undefined;
  /** 呼んだ時点の全件を取り直して返す */
  fetchAll: () => Promise<WorkIdsResponse>;
}

/** 値がまだ無い間の値一覧。毎回新しい空配列にしない（表示行の組み直しを避ける） */
export const NO_GROUP_VALUES: GroupValueItem[] = [];

/** 検索クエリのデバウンス時間。1文字ごとの全件検索発行を間引く */
const SEARCH_DEBOUNCE_MS = 250;

interface WorksPageParam {
  page: number;
}

function getNextWorksPageParam(
  lastPage: WorksPage,
  allPages: WorksPage[],
  lastPageParam: WorksPageParam,
): WorksPageParam | undefined {
  const loadedCount = allPages.reduce((sum, page) => sum + page.items.length, 0);
  if (lastPage.items.length === 0 || loadedCount >= lastPage.total) return undefined;
  return { page: lastPageParam.page + 1 };
}

/** 作品一覧の query の定義。解決済みの並びと seed をそのまま API に渡す。表示する側と、そのキャッシュを読む側で共有する */
function folderWorksInfiniteQueryOptions(view: WorksView, searchQuery: string) {
  return infiniteQueryOptions({
    queryKey: folderWorksKey(view, searchQuery),
    queryFn: ({ pageParam, signal }) =>
      getSmartFolderWorks(
        view.folder.id,
        {
          ...folderWorksParams(view, searchQuery),
          page: pageParam.page,
          limit: WORKS_DEFAULT_PAGE_SIZE,
        },
        { signal },
      ),
    initialPageParam: { page: 1 } as WorksPageParam,
    getNextPageParam: getNextWorksPageParam,
  });
}

interface WorksSummary {
  /** 絞り込み後の作品件数。キャッシュに無い間・取得に失敗している間は undefined */
  total: number | undefined;
  /** 読み込んだ作品が0件か。キャッシュに無い間は false */
  isEmpty: boolean;
}

/** 表示している作品一覧と同じキーのキャッシュを読む。取得も Suspense もしない（取得は Suspense 境界の中が持つ）。
 *  transition の間は、境界の外の画面が残っているので前の一覧の値が見える */
export function useLibraryWorksSummary(view: WorksView, searchQuery: string): WorksSummary {
  const { data } = useInfiniteQuery({
    ...folderWorksInfiniteQueryOptions(view, searchQuery),
    enabled: false,
    select: (cached): WorksSummary => ({
      total: cached.pages[cached.pages.length - 1]?.total,
      isEmpty: cached.pages.every((page) => page.items.length === 0),
    }),
  });
  return data ?? { total: undefined, isEmpty: false };
}

/** ページを1本の一覧にする。select に渡すので、キャッシュが変わらない限り同じ参照を返す
 *  （描画ごとに新しい配列にすると、一覧に依存するレイアウト計算と行・タイルの描き直しが毎回走る） */
function flattenWorksPages(data: InfiniteData<WorksPage, WorksPageParam>) {
  const lastPage = data.pages[data.pages.length - 1];
  return {
    works: data.pages.flatMap((page) => page.items),
    worksTotal: lastPage?.total,
    worksStats: lastPage?.stats,
  };
}

/** Suspense 境界配下でのみ使う作品一覧 */
export function useSuspenseLibraryWorks(view: WorksView, searchQuery: string) {
  const query = useSuspenseInfiniteQuery({
    ...folderWorksInfiniteQueryOptions(view, searchQuery),
    select: flattenWorksPages,
  });
  return {
    ...query.data,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
    refetchWorks: query.refetch,
  };
}

/** 作品一覧と同じ条件・並びの作品ID一覧（未読み込みの分を含む全件）。作品一覧と同じ無効化で取り直される。
 *  常には取らず、enabled のとき（2件以上の選択があるとき）だけ取る。fetchAll は呼んだ時点の全件を
 *  取り直して返す（Ctrl/Cmd+A の選択はこの時点のIDで決まる）。作品一覧でない view では fetchAll は使えない */
export function useLibraryWorkIds(
  view: ResolvedLibraryView,
  searchQuery: string,
  enabled: boolean,
): WorkIdsSource {
  const queryClient = useQueryClient();
  const folderId = view.folder.id;
  const params = view.kind === "works" ? folderWorksParams(view, searchQuery) : null;
  const { data, isFetching } = useQuery({
    queryKey: SMART_FOLDER_QUERY_KEYS.workIds(folderId, params ?? {}),
    queryFn:
      enabled && params
        ? ({ signal }) => getSmartFolderWorkIds(folderId, params, { signal })
        : skipToken,
  });
  return {
    data: params && enabled && !isFetching ? data : undefined,
    fetchAll: async () => {
      if (!params) throw new Error("作品一覧でないときは全件のIDを取れません");
      return queryClient.fetchQuery({
        ...smartFolderWorkIdsQueryOptions(folderId, params),
        staleTime: 0,
      });
    },
  };
}

/** 作品クエリのキーに渡す検索語。Suspense境界の外で維持して連続入力を間引く。
 *  間引くのは同じ範囲（scopeKey）の中の打鍵だけ。範囲が変わる描画と空への変更は同じ描画で反映し、
 *  前の検索語で別の一覧を取りに行かない */
export function useLibraryDebouncedSearchQuery(searchQuery: string, scopeKey: string) {
  return useDebouncedValue(searchQuery, SEARCH_DEBOUNCE_MS, searchQuery === "", scopeKey);
}

/** 開いているスマートフォルダー自身の値一覧（グループ分け）。値一覧のときだけ取得し、今のチップと検索語をかける。
 *  検索語は作品一覧と同じく間引いた値を使う */
function useFolderGroupValuesQuery(view: ResolvedLibraryView, debouncedSearchQuery: string) {
  const valueList = view.kind === "value-list" ? view : null;
  return useGroupValuesQuery(
    valueList?.groupBy ?? null,
    { folderId: view.folder.id, tags: view.selectedTags, q: debouncedSearchQuery },
    valueList?.groupSort ?? null,
    { keepPrevious: true },
  );
}

/**
 * 作品一覧以外の LibraryView 用クエリ。作品クエリは Suspense 境界の子へ下ろすため、
 * このフックは一覧を取得しない。
 */
export function useLibrarySupportingQueries(
  view: ResolvedLibraryView,
  debouncedSearchQuery: string,
) {
  const groupValuesQuery = useFolderGroupValuesQuery(view, debouncedSearchQuery);
  const {
    tagPrefixes,
    isError: isTagPrefixesError,
    refetch: refetchTagPrefixes,
  } = useTagPrefixes();

  return {
    groupValueItems: groupValuesQuery.data ?? NO_GROUP_VALUES,
    // 前の結果を出している間の0件は、今の絞り込みの結果ではないので取得中として扱う
    isGroupValuesLoading:
      groupValuesQuery.isLoading ||
      (groupValuesQuery.isPlaceholderData && groupValuesQuery.data?.length === 0),
    isGroupValuesError: groupValuesQuery.isError,
    refetchGroupValues: groupValuesQuery.refetch,
    tagPrefixes,
    isTagPrefixesError,
    refetchTagPrefixes,
  };
}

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

/** エラー一覧表示中だけ、missing件数を取得する（一括登録解除の導線・確認ダイアログ用） */
export function useMissingWorksCountQuery(enabled: boolean) {
  return useQuery({ ...missingWorksCountQueryOptions, enabled });
}

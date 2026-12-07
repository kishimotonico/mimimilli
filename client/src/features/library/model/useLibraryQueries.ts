// LibraryView が使う query 群・mutation 群の集約。
// コンポーネント側は返された view model を配線するだけにする。

import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  hashKey,
  infiniteQueryOptions,
  notifyManager,
  type InfiniteData,
  skipToken,
  useQuery,
  useQueryClient,
  useSuspenseInfiniteQuery,
} from "@tanstack/react-query";
import { WORKS_DEFAULT_PAGE_SIZE, type WorksPage } from "@mimimilli/shared";
import { getLibraryWorkIds, getLibraryWorks } from "../../../entities/library/api";
import { libraryWorkIdsQueryOptions } from "../../../entities/library/queryOptions";
import { LIBRARY_QUERY_KEYS } from "../../../entities/library/queryKeys";
import { useTagPrefixes } from "../../../entities/tag/useTagPrefixes";
import { missingWorksCountQueryOptions } from "../../../entities/work/missingWorksCountQueryOptions";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";
import type { WorksView } from "../../../entities/library/resolveLibraryView";
import { folderWorksKey } from "../../../entities/library/model/folderWorksRequest";
import {
  requestKeyPart,
  requireRequest,
  worksSelection,
} from "../../../entities/library/model/libraryRequest";
import type { WorkIdsSource } from "../../../widgets/work-list/ui/workResultsProps";
import { NO_GROUP_VALUES, useGroupValuesQuery } from "./useGroupValuesQuery";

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
      getLibraryWorks(
        {
          ...requireRequest(worksSelection(view, searchQuery)),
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

function summarizeWorks(cached: InfiniteData<WorksPage, WorksPageParam>): WorksSummary {
  return {
    total: cached.pages[cached.pages.length - 1]?.total,
    isEmpty: cached.pages.every((page) => page.items.length === 0),
  };
}

/** 表示している作品一覧と同じキーのキャッシュを読むだけ。取得も Suspense もしない（取得は Suspense 境界の中が持つ）
 *  し、observer も Query も作らない。作品一覧でない（view が null の）ときは何も読まないので、値一覧では
 *  空の Query を作らない。transition の間は、境界の外の画面が残っているので前の一覧の値が見える */
export function useLibraryWorksSummary(view: WorksView | null, searchQuery: string): WorksSummary {
  const queryClient = useQueryClient();
  const key = view ? folderWorksKey(view, searchQuery) : null;
  const hash = key ? hashKey(key) : null;
  const subscribe = useCallback(
    (notify: () => void) => {
      // 子が描画中に Query を作ると同期で通知が来る。描画の外へ遅らせる（useIsFetching と同じ）
      const batched = notifyManager.batchCalls(notify);
      return queryClient.getQueryCache().subscribe((event) => {
        if (event.query.queryHash === hash) batched();
      });
    },
    [queryClient, hash],
  );
  const read = () =>
    key ? queryClient.getQueryData<InfiniteData<WorksPage, WorksPageParam>>(key) : undefined;
  const total = useSyncExternalStore(subscribe, () => {
    const cached = read();
    return cached && summarizeWorks(cached).total;
  });
  const isEmpty = useSyncExternalStore(subscribe, () => {
    const cached = read();
    return cached ? summarizeWorks(cached).isEmpty : false;
  });
  return useMemo(() => ({ total, isEmpty }), [total, isEmpty]);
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
  const part = view.kind === "works" ? worksSelection(view, searchQuery) : null;
  const selection = part?.ok ? part.value : null;
  const { data, isFetching } = useQuery({
    queryKey: LIBRARY_QUERY_KEYS.workIds(part ? requestKeyPart(part) : {}),
    queryFn:
      enabled && selection ? ({ signal }) => getLibraryWorkIds(selection, { signal }) : skipToken,
  });
  return {
    data: selection && enabled && !isFetching ? data : undefined,
    fetchAll: async () => {
      if (!part) throw new Error("作品一覧でないときは全件のIDを取れません");
      return queryClient.fetchQuery({
        ...libraryWorkIdsQueryOptions(requireRequest(part)),
        staleTime: 0,
      });
    },
  };
}

/** 開いているスマートフォルダー自身の値一覧（グループ分け）。値一覧のときだけ取得し、今のチップと検索語をかける。
 *  検索語は作品一覧と同じく間引いた値を使う */
function useFolderGroupValuesQuery(view: ResolvedLibraryView, debouncedSearchQuery: string) {
  const valueList = view.kind === "value-list" ? view : null;
  return useGroupValuesQuery(
    valueList?.groupBy ?? null,
    {
      query: view.folder.query,
      group: null,
      tags: view.selectedTags,
      q: debouncedSearchQuery,
    },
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

/** エラー一覧表示中だけ、missing件数を取得する（一括登録解除の導線・確認ダイアログ用） */
export function useMissingWorksCountQuery(enabled: boolean) {
  return useQuery({ ...missingWorksCountQueryOptions, enabled });
}

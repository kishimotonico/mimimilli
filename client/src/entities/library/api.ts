// 作品一覧・作品ID・値一覧の API（ADR-0049）。検索条件を本文で送る。
// 依存方向: shared/api/http のみを参照する。
import { getParsed, postParsed } from "../../shared/api/http";
import {
  EMPTY_QUERY,
  libraryGroupsResponseSchema,
  libraryLookupResponseSchema,
  workIdsResponseSchema,
  worksPageSchema,
  type GroupBy,
  type GroupSortId,
  type LibraryGroupsResponse,
  type LibraryLookupResponse,
  type LibraryQuery,
  type ScanRecordKind,
  type SortId,
  type WorkChangeKind,
  type WorkIdsResponse,
  type WorksPage,
} from "@mimimilli/shared";

/** 結果の集合と並びを決める本文。作品一覧・作品ID一覧で共通 */
export interface LibrarySelection {
  query: LibraryQuery;
  /** 選んだ値。値の検証は server が行う */
  group?: { by: GroupBy; value: string };
  sort: SortId;
  seed?: number;
}

export interface LibraryWorksRequest extends LibrarySelection {
  page: number;
  limit: number;
  /** スキャン記録の作品だけに絞る（スキャン画面） */
  scanRecord?: ScanRecordKind;
  scanChange?: WorkChangeKind;
}

export interface LibraryGroupsRequest {
  query: LibraryQuery;
  group?: { by: GroupBy; value: string };
  groupBy: GroupBy;
  groupSort: GroupSortId;
}

export async function getLibraryWorks(
  request: LibraryWorksRequest,
  options?: { signal?: AbortSignal },
): Promise<WorksPage> {
  return postParsed(worksPageSchema, "/library/works", request, options);
}

/** 作品一覧と同じ条件・並びの作品IDと、そのうちお気に入りの作品ID。ページングなし */
export async function getLibraryWorkIds(
  selection: LibrarySelection,
  options?: { signal?: AbortSignal },
): Promise<WorkIdsResponse> {
  return postParsed(workIdsResponseSchema, "/library/work-ids", selection, options);
}

export async function getLibraryGroups(
  request: LibraryGroupsRequest,
  options?: { signal?: AbortSignal },
): Promise<LibraryGroupsResponse> {
  return postParsed(libraryGroupsResponseSchema, "/library/groups", request, options);
}

/** パレットの候補（タグ・作品・パターン）。検索条件とは切り離している */
export async function getLibraryLookup(
  q: string,
  options?: { signal?: AbortSignal },
): Promise<LibraryLookupResponse> {
  return getParsed(
    libraryLookupResponseSchema,
    `/library/lookup?q=${encodeURIComponent(q)}`,
    options,
  );
}

/** 「すべて」の作品一覧（空の検索条件）。ライブラリ全体の件数・統計と、スキャン記録の作品の取得に使う */
export async function getAllWorks(
  params: {
    page?: number;
    limit: number;
    scanRecord?: ScanRecordKind;
    scanChange?: WorkChangeKind;
  },
  options?: { signal?: AbortSignal },
): Promise<WorksPage> {
  return getLibraryWorks({ query: EMPTY_QUERY, sort: "added-desc", page: 1, ...params }, options);
}

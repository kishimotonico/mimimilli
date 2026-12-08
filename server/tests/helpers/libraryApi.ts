// POST /api/library/works・work-ids・groups を叩く本文の組み立て（テスト用）。
import {
  EMPTY_QUERY,
  type GroupBy,
  type GroupSortId,
  type LibraryQuery,
  type SortId,
} from "@mimimilli/shared";

type RequestArgs = [path: string, init: RequestInit];

export function postJson(path: string, body: unknown): RequestArgs {
  return [
    path,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
  ];
}

interface Selection {
  query?: LibraryQuery;
  group?: { by: GroupBy; value: string };
  sort?: SortId;
  seed?: number;
}

export interface WorksBody extends Selection {
  page?: number;
  limit?: number;
  scanRecord?: "new" | "updated";
  scanChange?: string;
}

export const worksPost = (body: WorksBody = {}): RequestArgs =>
  postJson("/api/library/works", { query: EMPTY_QUERY, sort: "added-desc", ...body });

export const workIdsPost = (body: Selection = {}): RequestArgs =>
  postJson("/api/library/work-ids", { query: EMPTY_QUERY, sort: "added-desc", ...body });

export const groupsPost = (body: {
  query?: LibraryQuery;
  group?: { by: GroupBy; value: string };
  groupBy: GroupBy;
  groupSort?: GroupSortId;
}): RequestArgs =>
  postJson("/api/library/groups", { query: EMPTY_QUERY, groupSort: "count-desc", ...body });

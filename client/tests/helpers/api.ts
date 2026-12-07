import { vi } from "vitest";
import {
  formatKeyword,
  groupByKey,
  type GroupBy,
  type KeywordTerm,
  type LibraryQuery,
} from "@mimimilli/shared";
import { rejectUnmockedFetch } from "../unit/setup";

export interface ApiRequest {
  method: string;
  url: URL;
  params: Record<string, string>;
  body: unknown;
  init: RequestInit | undefined;
}

type Reply = Response | object | string | number | boolean | null | undefined;
type Handler = Reply | ((request: ApiRequest) => Reply | Promise<Reply>);

/** キーは `METHOD /api/path`。`:name` はパスセグメント1つに一致し、params に decode 済みで入る */
export type ApiRoutes = Record<string, Handler>;

export function apiResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function apiNoContent(): Response {
  return new Response(null, { status: 204 });
}

export function apiError(status: number, code: string, message = code): Response {
  return apiResponse({ error: { code, message } }, status);
}

interface CompiledRoute {
  key: string;
  method: string;
  segments: string[];
  handler: Handler;
}

function compile(routes: ApiRoutes): CompiledRoute[] {
  return Object.entries(routes).map(([key, handler]) => {
    const [method, path] = key.split(" ");
    if (!method || !path) throw new Error(`ルートキーは "METHOD /path" 形式: ${key}`);
    return { key, method, segments: path.split("/"), handler };
  });
}

function matchSegments(pattern: string[], pathname: string): Record<string, string> | null {
  const actual = pathname.split("/");
  if (actual.length !== pattern.length) return null;
  const params: Record<string, string> = {};
  for (const [i, segment] of pattern.entries()) {
    if (segment.startsWith(":")) params[segment.slice(1)] = decodeURIComponent(actual[i]!);
    else if (segment !== actual[i]) return null;
  }
  return params;
}

/**
 * /api/library/* の POST 本文の要点を url の search に写す。画面の状態（並び・ページ・選んだ値・チップ・検索語）を
 * request.url.searchParams と urlsTo で読めるようにするための、テスト用の観測の窓（本文そのものは request.body）
 */
function libraryBodySearch(body: unknown): string {
  const params = new URLSearchParams();
  if (typeof body !== "object" || body === null) return "";
  const b = body as Record<string, unknown>;
  const scalar = (key: string) => {
    if (b[key] !== undefined) params.set(key, String(b[key]));
  };
  if (b.groupBy) params.set("groupBy", groupByKey(b.groupBy as GroupBy));
  scalar("groupSort");
  scalar("sort");
  scalar("seed");
  scalar("page");
  scalar("limit");
  scalar("scanRecord");
  scalar("scanChange");
  const group = b.group as { value: string } | undefined;
  if (group) params.set("group", group.value);
  const query = b.query as LibraryQuery | undefined;
  if (query) {
    const state = viewStateOf(query);
    if (state.q !== undefined) params.set("q", state.q);
    for (const tag of state.tags ?? []) params.append("tags", tag);
  }
  const search = params.toString();
  return search === "" ? "" : `?${search}`;
}

function parseBody(init?: RequestInit): unknown {
  return typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
}

export interface ApiMock {
  calls: ApiRequest[];
  /** `METHOD /api/path` と同じキーで呼び出しを絞る */
  requestsTo(key: string): ApiRequest[];
  /** requestsTo と同じ絞り込みで、クエリ文字列つきのパス（/api/smart-folders/all/works?page=1 など）を返す */
  urlsTo(key: string): string[];
  /** 記録済みの呼び出しを捨てる（以降の呼び出しだけを検証したいとき） */
  clear(): void;
}

/** fetch 境界のモック。一致しない呼び出しはテストを失敗させる。応答の中身は呼び出し側が builders 経由で作る */
export type ApiHandler = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** ルート定義から fetch 互換のハンドラーを作る。一致しない呼び出しはテストを失敗させる */
export function createApiHandler(
  routes: ApiRoutes,
  record?: (key: string, request: ApiRequest) => void,
): ApiHandler {
  const compiled = compile(routes);
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    for (const route of compiled) {
      if (route.method !== method) continue;
      const params = matchSegments(route.segments, url.pathname);
      if (!params) continue;
      const body = parseBody(init);
      if (method !== "GET" && url.pathname.startsWith("/api/library/"))
        url.search = libraryBodySearch(body);
      const request: ApiRequest = { method, url, params, body, init };
      record?.(route.key, request);
      const reply =
        typeof route.handler === "function"
          ? await (route.handler as (request: ApiRequest) => Reply)(request)
          : route.handler;
      if (reply instanceof Response) return reply;
      // 値一覧の応答は { items, paths }。配列で書いたものは items の省略形
      const isGroups = route.key === "POST /api/library/groups" && Array.isArray(reply);
      // 実サーバーは groupBy が tag のときだけ paths（タグの階層）を返す
      const paths =
        (body as { groupBy?: { kind?: string } } | null)?.groupBy?.kind === "tag" ? [] : null;
      return apiResponse(isGroups ? { items: reply, paths } : reply);
    }
    return rejectUnmockedFetch(input, init);
  };
}

/** fetch 境界のモック。一致しない呼び出しはテストを失敗させる。応答の中身は呼び出し側が builders 経由で作る */
export function mockApi(routes: ApiRoutes): ApiMock {
  const calls: ApiRequest[] = [];
  const hits: { key: string; request: ApiRequest }[] = [];
  const handler = createApiHandler(routes, (key, request) => {
    calls.push(request);
    hits.push({ key, request });
  });

  vi.stubGlobal("fetch", vi.fn(handler));

  return {
    calls,
    requestsTo: (key) => hits.filter((hit) => hit.key === key).map((hit) => hit.request),
    urlsTo: (key) =>
      hits
        .filter((hit) => hit.key === key)
        .map((hit) => hit.request.url.pathname + hit.request.url.search),
    clear: () => {
      calls.length = 0;
      hits.length = 0;
    },
  };
}

/** 本文に入る検索条件を、画面の状態（チップのタグ・検索語）に読み戻す。定義の検索条件が空のときの観測用 */
function viewStateOf(query: LibraryQuery): { tags?: string[]; q?: string } {
  const tags = query.tags.all.flatMap((term) => (term.kind === "tag" ? [term.tag as string] : []));
  const keyword = query.keyword as KeywordTerm[] | null;
  return {
    ...(tags.length > 0 ? { tags } : {}),
    ...(keyword !== null ? { q: formatKeyword(keyword) } : {}),
  };
}

interface GroupsBody {
  query: LibraryQuery;
  group?: { by: GroupBy; value: string };
  groupBy: GroupBy;
  groupSort: string;
}

/** POST /library/groups の本文を、画面の状態（グループ分け・値の並び・選んだ値・チップ・検索語）として返す。あるキーだけを返す */
export function groupsQueryOf(request: ApiRequest): Record<string, string | string[]> {
  const body = request.body as GroupsBody;
  return {
    groupBy: groupByKey(body.groupBy),
    groupSort: body.groupSort,
    ...(body.group ? { group: body.group.value } : {}),
    ...viewStateOf(body.query),
  };
}

interface WorksBody {
  query: LibraryQuery;
  group?: { by: GroupBy; value: string };
  sort: string;
  seed?: number;
  page?: number;
  limit?: number;
  scanRecord?: string;
  scanChange?: string;
}

/** POST /library/works の本文を、画面の状態（並び・seed・ページ・選んだ値・チップ・検索語）として返す。あるキーだけを返す */
export function worksQueryOf(request: ApiRequest): Record<string, unknown> {
  const body = request.body as WorksBody;
  const { query: _query, group, ...rest } = body;
  return {
    ...rest,
    ...(group ? { group: group.value } : {}),
    ...viewStateOf(body.query),
  };
}

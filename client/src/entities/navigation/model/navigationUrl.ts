import { ALL_SMART_FOLDER_ID, type LibraryQuery } from "@mimimilli/shared";
import { paramsToQuery, queryToParams } from "./libraryQueryUrl";
import { formatSearch, getAllParams, getParam, parseSearch } from "./urlParams";

export interface LibraryUrlState {
  /** スマートフォルダーの ID。URL だけでは存在を決められない（resolveLibraryView が突き合わせる） */
  folderId: string;
  /** グループ分けで選んだ値。null なら値一覧 */
  group: string | null;
  /** 検索条件。null は保存どおり（URL に欄のパラメーターを足さない） */
  query: LibraryQuery | null;
  selectedWorkId: string | null;
}

export interface FilesUrlState {
  relPath: string[];
  selectedRelPath: string[] | null;
}

export type NavigationUrlState =
  | { mode: "library"; library: LibraryUrlState }
  | { mode: "files"; files: FilesUrlState }
  | { mode: "workPage"; workId: string }
  | { mode: "playlist"; playlistId: string };

export interface NavigationParseResult {
  state: NavigationUrlState;
  canonicalUrl: string;
  warnings: string[];
}

export const DEFAULT_LIBRARY_URL_STATE: LibraryUrlState = {
  folderId: ALL_SMART_FOLDER_ID,
  group: null,
  query: null,
  selectedWorkId: null,
};

function defaultResult(warnings: string[]): NavigationParseResult {
  const state: NavigationUrlState = {
    mode: "library",
    library: { ...DEFAULT_LIBRARY_URL_STATE },
  };
  return { state, canonicalUrl: serializeNavigationUrl(state), warnings };
}

function decodePathSegment(raw: string, warnings: string[]): string | null {
  try {
    const value = decodeURIComponent(raw);
    if (!isSafeRelativeSegment(value)) {
      warnings.push(`安全でないパス segment を拒否しました: ${raw}`);
      return null;
    }
    return value;
  } catch {
    warnings.push(`URL decode に失敗しました: ${raw}`);
    return null;
  }
}

function isSafeRelativeSegment(value: string): boolean {
  return (
    value.length > 0 &&
    value !== "." &&
    value !== ".." &&
    !value.includes("/") &&
    !value.includes("\\") &&
    !value.includes("\0")
  );
}

function parseSelectedRelPath(value: string, warnings: string[]): string[] | null {
  if (!value || value.startsWith("/") || value.startsWith("\\") || /^[A-Za-z]:/.test(value)) {
    warnings.push(`root 相対でない選択パスを拒否しました: ${value}`);
    return null;
  }
  const segments = value.split("/");
  if (!segments.every(isSafeRelativeSegment)) {
    warnings.push(`安全でない選択パスを拒否しました: ${value}`);
    return null;
  }
  return segments;
}

export function parseNavigationUrl(input: string | URL): NavigationParseResult {
  const url = input instanceof URL ? input : new URL(input, "http://mimimilli.local");
  const warnings: string[] = [];
  const { params, rejected } = parseSearch(url.search);
  for (const piece of rejected)
    warnings.push(`URL decode に失敗したパラメーターを外しました: ${piece}`);

  if (url.hash) warnings.push(`未対応の URL hash を削除しました: ${url.hash}`);

  if (url.pathname === "/") {
    return defaultResult(warnings);
  }

  const rawSegments = url.pathname.split("/").filter(Boolean);
  const segments: string[] = [];
  for (const raw of rawSegments) {
    const decoded = decodePathSegment(raw, warnings);
    if (decoded === null) return defaultResult(warnings);
    segments.push(decoded);
  }

  if (segments[0] === "library") {
    if (segments.length > 2) {
      warnings.push(`スマートフォルダーの階層として不正な URL を拒否しました: ${url.pathname}`);
      return defaultResult(warnings);
    }
    const folderId = segments[1] ?? ALL_SMART_FOLDER_ID;
    const parsedQuery = paramsToQuery(params);
    warnings.push(...parsedQuery.warnings);
    const state: NavigationUrlState = {
      mode: "library",
      library: {
        folderId,
        group: getParam(params, "group") || null,
        query: parsedQuery.query,
        selectedWorkId: getParam(params, "work") || null,
      },
    };
    return { state, canonicalUrl: serializeNavigationUrl(state), warnings };
  }

  if (segments[0] === "work") {
    const workId = segments[1];
    if (segments.length !== 2 || !workId) {
      warnings.push(`作品ページの階層として不正な URL を拒否しました: ${url.pathname}`);
      return defaultResult(warnings);
    }
    const state: NavigationUrlState = { mode: "workPage", workId };
    return { state, canonicalUrl: serializeNavigationUrl(state), warnings };
  }

  if (segments[0] === "playlist") {
    const playlistId = segments[1];
    if (segments.length !== 2 || !playlistId) {
      warnings.push(`プレイリストの階層として不正な URL を拒否しました: ${url.pathname}`);
      return defaultResult(warnings);
    }
    const state: NavigationUrlState = { mode: "playlist", playlistId };
    return { state, canonicalUrl: serializeNavigationUrl(state), warnings };
  }

  if (segments[0] === "files") {
    const selectedValues = getAllParams(params, "sel");
    if (selectedValues.length > 1) warnings.push("複数の sel query のうち先頭だけを使用しました");
    const selectedRelPath = selectedValues[0]
      ? parseSelectedRelPath(selectedValues[0], warnings)
      : null;
    const state: NavigationUrlState = {
      mode: "files",
      files: { relPath: segments.slice(1), selectedRelPath },
    };
    return { state, canonicalUrl: serializeNavigationUrl(state), warnings };
  }

  warnings.push(`存在しない画面 URL を拒否しました: ${url.pathname}`);
  return defaultResult(warnings);
}

function encodeSegments(segments: string[]): string {
  return segments.map((segment) => encodeURIComponent(segment)).join("/");
}

export function serializeNavigationUrl(state: NavigationUrlState): string {
  const params: (readonly [string, string | null])[] = [];
  let pathname: string;

  if (state.mode === "workPage") {
    pathname = `/work/${encodeURIComponent(state.workId)}`;
  } else if (state.mode === "playlist") {
    pathname = `/playlist/${encodeURIComponent(state.playlistId)}`;
  } else if (state.mode === "library") {
    const { folderId, group, query, selectedWorkId } = state.library;
    pathname = `/library/${encodeURIComponent(folderId)}`;
    if (group !== null) params.push(["group", group]);
    if (selectedWorkId) params.push(["work", selectedWorkId]);
    if (query !== null) params.push(...queryToParams(query));
  } else {
    const suffix = encodeSegments(state.files.relPath);
    pathname = suffix ? `/files/${suffix}` : "/files";
    if (state.files.selectedRelPath?.length) {
      params.push(["sel", state.files.selectedRelPath.join("/")]);
    }
  }

  const search = formatSearch(params);
  return search ? `${pathname}?${search}` : pathname;
}

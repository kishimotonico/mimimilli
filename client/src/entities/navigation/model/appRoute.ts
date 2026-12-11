import {
  createRandomSeed,
  groupSortIdSchema,
  isRandomSeed,
  sortIdSchema,
  type GroupSortId,
} from "@mimimilli/shared";
import type { SortId } from "../../library/types";
import { readLastSort } from "../../library/lastSort";
import { urlWorkIdOfSelection, type WorkSelection } from "../../library/workSelection";
import { viewSelectionScopeKey } from "../../library/viewSelectionScope";
import type { RouteCodec, RouteParseResult } from "../../../shared/model/useRouteHistorySync";
import {
  DEFAULT_LIBRARY_URL_STATE,
  parseNavigationUrl,
  serializeNavigationUrl,
  type FilesUrlState,
  type LibraryUrlState,
  type NavigationUrlState,
} from "./navigationUrl";

/** Libraryの状態。sort・carriedSort・groupSort・seed は URL に出さず履歴エントリーの状態に書く（ADR-0041）。
 *  workSelection は URL にも履歴エントリーにも書かない */
export type LibraryRoute = LibraryUrlState & {
  /** このページで選んだ並び。null なら、既定の並び → 引き継いだ並び。入り直すと捨てる */
  sort: SortId | null;
  /** 引き継いだ並び。ビューへ入る直前に見ていた作品一覧の並びで、表示中のビューの carryOut に補正で合わせる */
  carriedSort: SortId;
  /** 今の値一覧の並び。null なら既定の並び */
  groupSort: GroupSortId | null;
  /** ランダムの seed。クライアントだけが発行する */
  seed: number;
  /** 作品の選択の保持（ADR-0045）。アンカーとカーソルを持つので、1件・0件に戻ったあとも Shift+クリックの起点が残る。
   *  null なら `selectedWorkId` だけで決まる（1件か未選択で、アンカーはその作品）。null でないなら選択が
   *  `selectedWorkId` と一致する（1件ならその作品、0件・2件以上なら null）。この不変条件は normalizeAppRoute が保つ */
  workSelection: WorkSelection | null;
  /** 開いているスマートフォルダーの、解決済みのグループ分けのキー（グループ分け無しは空文字）。一覧を取り直すたびに
   *  normalizeLibraryFolder が合わせ、変わったときに保持した作品の選択を捨てる。まだ一覧を見ていない間は null */
  groupByKey: string | null;
};

/** 集中モード。URL には出さず、履歴エントリーの状態にだけ書く */
export type RouteLayer = { kind: "focus" } | null;

/** URLは表示中の画面だけを表すが、Library・Filesの状態は他の画面にいる間も保持する */
export type AppRoute = {
  library: LibraryRoute;
  files: FilesUrlState;
  layer: RouteLayer;
} & (
  | { mode: "library" }
  | { mode: "files" }
  | { mode: "workPage"; workId: string }
  | { mode: "playlist"; playlistId: string }
);

export type AppMode = AppRoute["mode"];
/** 対象の指定なしで切り替えられる画面 */
export type SwitchableAppMode = Exclude<AppMode, "workPage" | "playlist">;

/** 起動時と初期化時のroute。seed はクライアントが作る */
export function createInitialAppRoute(): AppRoute {
  return {
    mode: "library",
    library: {
      ...DEFAULT_LIBRARY_URL_STATE,
      sort: null,
      carriedSort: readLastSort(),
      groupSort: null,
      seed: createRandomSeed(),
      workSelection: null,
      groupByKey: null,
    },
    files: { relPath: [], selectedRelPath: null },
    layer: null,
  };
}

/** 履歴エントリーに書く部分 */
type AppRouteEntryState = { layer: RouteLayer } & (
  | { sort: SortId | null; carriedSort: SortId; groupSort: GroupSortId | null; seed: number }
  | { sort?: undefined; carriedSort?: undefined; groupSort?: undefined; seed?: undefined }
);

export function toNavigationUrlState(route: AppRoute): NavigationUrlState {
  switch (route.mode) {
    case "library": {
      const {
        sort: _sort,
        carriedSort: _carriedSort,
        groupSort: _groupSort,
        seed: _seed,
        workSelection: _workSelection,
        groupByKey: _groupByKey,
        ...library
      } = route.library;
      return { mode: "library", library };
    }
    case "files":
      return { mode: "files", files: route.files };
    case "workPage":
      return { mode: "workPage", workId: route.workId };
    case "playlist":
      return { mode: "playlist", playlistId: route.playlistId };
  }
}

/** sort・carriedSort・groupSort・seed は library 画面のエントリーにだけ書く（読む側の applyEntryState と対称） */
function toEntryState(route: AppRoute): AppRouteEntryState {
  if (route.mode !== "library") return { layer: route.layer };
  const { sort, carriedSort, groupSort, seed } = route.library;
  return { sort, carriedSort, groupSort, seed, layer: route.layer };
}

function applyNavigationUrlState(route: AppRoute, state: NavigationUrlState): AppRoute {
  const { library, files } = route;
  switch (state.mode) {
    case "library":
      return {
        mode: "library",
        library: {
          ...state.library,
          sort: library.sort,
          carriedSort: library.carriedSort,
          groupSort: library.groupSort,
          seed: library.seed,
          workSelection: library.workSelection,
          groupByKey: library.groupByKey,
        },
        files,
        layer: null,
      };
    case "files":
      return { mode: "files", library, files: state.files, layer: null };
    case "workPage":
      return { mode: "workPage", workId: state.workId, library, files, layer: null };
    case "playlist":
      return { mode: "playlist", playlistId: state.playlistId, library, files, layer: null };
  }
}

/** route の遷移の結果に常に通す補正（routeStore の normalize）。保持している作品の選択を、選択が属する範囲が
 *  変わった・ライブラリの一覧を離れた・`?work=` が選択と食い違ったときに捨て、不変条件を保つ。
 *  変更が無ければ next をそのまま返す */
export function normalizeAppRoute(current: AppRoute, next: AppRoute): AppRoute {
  const { workSelection } = next.library;
  if (workSelection === null) return next;
  const keep =
    next.mode === "library" &&
    urlWorkIdOfSelection(workSelection) === next.library.selectedWorkId &&
    viewSelectionScopeKey(current.library) === viewSelectionScopeKey(next.library);
  return keep ? next : { ...next, library: { ...next.library, workSelection: null } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readLayer(entryState: unknown): RouteLayer {
  return isRecord(entryState) && isRecord(entryState.layer) && entryState.layer.kind === "focus"
    ? { kind: "focus" }
    : null;
}

/** 層は履歴エントリーの状態から読み、無ければ開かない。sort・carriedSort・groupSort・seed は URL の library 部分と同じく
 *  library 画面のエントリーからだけ読み、書かれていない・読めない項目は現在のrouteの値を保つ */
function applyEntryState(route: AppRoute, entryState: unknown): AppRoute {
  const layered = { ...route, layer: readLayer(entryState) };
  if (!isRecord(entryState) || layered.mode !== "library") return layered;
  const sortResult = sortIdSchema.nullable().safeParse(entryState.sort);
  const carriedSortResult = sortIdSchema.safeParse(entryState.carriedSort);
  const groupSortResult = groupSortIdSchema.nullable().safeParse(entryState.groupSort);
  const seed = entryState.seed;
  return {
    ...layered,
    library: {
      ...layered.library,
      sort: sortResult.success ? sortResult.data : layered.library.sort,
      carriedSort: carriedSortResult.success ? carriedSortResult.data : layered.library.carriedSort,
      groupSort: groupSortResult.success ? groupSortResult.data : layered.library.groupSort,
      seed: isRandomSeed(seed) ? seed : layered.library.seed,
    },
  };
}

export const appRouteCodec: RouteCodec<AppRoute> = {
  parse(href, entryState): RouteParseResult<AppRoute> {
    const { state, canonicalUrl, warnings } = parseNavigationUrl(href);
    return {
      canonicalUrl,
      warnings,
      apply: (current) => applyEntryState(applyNavigationUrlState(current, state), entryState),
    };
  },
  serialize: (route) => ({
    url: serializeNavigationUrl(toNavigationUrlState(route)),
    entryState: toEntryState(route),
  }),
};

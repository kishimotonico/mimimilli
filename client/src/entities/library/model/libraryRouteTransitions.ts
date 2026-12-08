// Library の各操作が現在のrouteから次のrouteとpush/replaceを決める（ADR-0013・ADR-0031・ADR-0041）。
import {
  ALL_SMART_FOLDER_ID,
  EMPTY_QUERY,
  createRandomSeed,
  normalizeGroupValue,
  sameQuery,
  tryNormalizeQuery,
  type GroupSortId,
  type KeywordTerm,
  type LibraryQuery,
  type SmartFolder,
  type SortId,
  type TagTerm,
} from "@mimimilli/shared";
import type { RouteTransition } from "../../../shared/model/routeStore";
import { groupByKey } from "../../smart-folder/groupByKey";
import type { AppRoute, LibraryRoute } from "../../navigation/model/appRoute";
import { placeTagTerm, withKeyword, type TagSide } from "./queryEdits";
import { singleWorkSelection, urlWorkIdOfSelection, type WorkSelection } from "../workSelection";

type Transition = RouteTransition<AppRoute>;

function withLibrary(route: AppRoute, patch: Partial<LibraryRoute>): AppRoute {
  return {
    mode: "library",
    library: { ...route.library, ...patch },
    files: route.files,
    layer: route.layer,
  };
}

/** route に持つ検索条件。定義の検索条件と同じなら null（保存どおり） */
function storedQuery(base: LibraryQuery, next: LibraryQuery): LibraryQuery | null {
  return sameQuery(base, next) ? null : next;
}

function sameStored(a: LibraryQuery | null, b: LibraryQuery | null): boolean {
  return a === null || b === null ? a === b : sameQuery(a, b);
}

/** 入り直し。今の並び（作品・値）を捨て、新しい seed にする。行き先が今のライブラリ画面と同じ場所なら
 *  履歴を積まず置き換える（サイドバーで開いている行を押し直す、など） */
function enter(
  route: AppRoute,
  patch: Pick<LibraryRoute, "folderId" | "group" | "query">,
): Transition {
  const { library } = route;
  const sameDestination =
    route.mode === "library" &&
    library.folderId === patch.folderId &&
    library.group === patch.group &&
    library.selectedWorkId === null &&
    sameStored(library.query, patch.query);
  return {
    route: withLibrary(route, {
      ...patch,
      selectedWorkId: null,
      sort: null,
      groupSort: null,
      seed: createRandomSeed(),
    }),
    ...(sameDestination ? { replace: true } : {}),
  };
}

/** サイドバーからスマートフォルダーへ入る。このページで足した検索条件は持ち越さない（保存どおりで開く） */
export function openLibraryFolder(route: AppRoute, folderId: string): Transition {
  return enter(route, { folderId, group: null, query: null });
}

/** await をはさんだ保存・作成のあと、そのスマートフォルダーを絞り込みなしで開く。新規は履歴を積み、
 *  上書き（overwrite）は置き換える */
export function settleLibraryFolder(
  route: AppRoute,
  folderId: string,
  overwrite: boolean,
): Transition {
  const transition = openLibraryFolder(route, folderId);
  return overwrite ? { ...transition, replace: true } : transition;
}

/** グループ分けを変えた保存の直後に、そのスマートフォルダーを指している library の group・groupSort・複数選択を外す（補正）。
 *  チップ・検索語・並び・seed は残す */
export function dropLibraryGroup(route: AppRoute, folderId: string): LibraryRoute | null {
  const { library } = route;
  if (library.folderId !== folderId) return null;
  if (library.group === null && library.groupSort === null && library.workSelection === null) {
    return null;
  }
  return { ...library, group: null, groupSort: null, workSelection: null };
}

/** 保持しているライブラリを、スマートフォルダー一覧に合わせて書き戻す（補正）。存在しないスマートフォルダーは
 *  「すべて」へ、今のグループ分けの形に合わない group は落とす。解決済みのグループ分けが前に見たものから
 *  変わったときは、前のグループ分けで作った作品の選択を捨てる（同じ値が両方で有効でも別の一覧になるため）。
 *  チップ・検索語・並びは保つ */
export function normalizeLibraryFolder(
  route: AppRoute,
  folders: readonly SmartFolder[],
): LibraryRoute | null {
  const { library } = route;
  const folder = folders.find((item) => item.id === library.folderId);
  if (folder === undefined) return { ...library, folderId: ALL_SMART_FOLDER_ID, group: null };
  let next = library;
  if (
    next.group !== null &&
    (folder.groupBy === null || normalizeGroupValue(folder.groupBy, next.group) === null)
  ) {
    next = { ...next, group: null };
  }
  const key = groupByKey(folder.groupBy);
  if (next.groupByKey !== key) {
    next = { ...next, groupByKey: key, workSelection: null };
  }
  return next === library ? null : next;
}

/** サイドバーのクイックオーバーレイから、グループの値の作品一覧へ入る */
export function openLibraryGroupValue(
  route: AppRoute,
  folderId: string,
  group: string,
): Transition {
  return enter(route, { folderId, group, query: null });
}

/** 開いているスマートフォルダーの値を選ぶ。値一覧からは作品一覧へ、作品一覧の選んだ値のチップからは
 *  兄弟の値へ移る。チップ・検索語・並びは保つ */
export function selectLibraryGroupValue(route: AppRoute, group: string): Transition | null {
  if (route.library.group === group) return null;
  return { route: withLibrary(route, { group, selectedWorkId: null }) };
}

/** プレビュー・作品ページなどでのタグの主クリック。常に「すべて」＋そのタグ（ADR-0041）。
 *  すでに「すべて」にいるときは並びと seed を保つ */
export function openLibraryTag(route: AppRoute, term: TagTerm): Transition {
  const query = placeTagTerm(EMPTY_QUERY, term, "all");
  if (!query.ok) throw new Error(query.message);
  if (route.library.folderId === ALL_SMART_FOLDER_ID) {
    return {
      route: withLibrary(route, {
        group: null,
        query: storedQuery(EMPTY_QUERY, query.query),
        selectedWorkId: null,
      }),
    };
  }
  return enter(route, {
    folderId: ALL_SMART_FOLDER_ID,
    group: null,
    query: storedQuery(EMPTY_QUERY, query.query),
  });
}

/** 今の検索条件を next にする。定義の検索条件（baseQuery）と同じなら null（保存どおり）を書く。
 *  next は呼び出し側が組んだ正規形で、正規形にできなければ何もしない（理由は呼び出し側が先に出す） */
export function setLibraryQuery(
  route: AppRoute,
  baseQuery: LibraryQuery,
  next: LibraryQuery,
  history: "push" | "replace",
): Transition | null {
  const normalized = tryNormalizeQuery(next);
  if (!normalized.ok) return null;
  const query = storedQuery(baseQuery, normalized.query);
  if (sameStored(route.library.query, query) && route.mode === "library" && route.layer === null) {
    return null;
  }
  // 打鍵（replace）は選択中の作品を動かさない。チップの操作（push）は選択を外す
  const selected = history === "replace" ? {} : { selectedWorkId: null };
  return {
    route: withLibrary(route, { query, ...selected }),
    ...(history === "replace" && route.mode === "library" ? { replace: true } : {}),
  };
}

/** 「戻す」。検索条件と、今いるページのソートを捨てて保存どおりにする。履歴を積む。
 *  作品一覧（値を選んでいても）は作品のソート、値一覧は値のソートで、別のページのソートは触らない */
export function resetLibraryQuery(
  route: AppRoute,
  heldKind: "works" | "value-list",
): Transition | null {
  const { query, sort, groupSort } = route.library;
  const own = heldKind === "value-list" ? { groupSort } : { sort };
  if (query === null && Object.values(own).every((value) => value === null)) return null;
  const reset = heldKind === "value-list" ? { groupSort: null } : { sort: null };
  return { route: withLibrary(route, { query: null, ...reset, selectedWorkId: null }) };
}

/** タグの Ctrl+クリック・クイックオーバーレイの追加ボタン・「＋タグ」。今の検索条件の含む・NOT の側へタグ・パターンを足す（反対側にあれば移る） */
export function addLibraryTag(
  route: AppRoute,
  baseQuery: LibraryQuery,
  term: TagTerm,
  side: TagSide,
): Transition | null {
  const current = route.library.query ?? baseQuery;
  const next = placeTagTerm(current, term, side);
  if (!next.ok) return null;
  if (sameQuery(current, next.query) && route.mode === "library" && route.layer === null) {
    return null;
  }
  return {
    route: withLibrary(route, {
      query: storedQuery(baseQuery, next.query),
      selectedWorkId: null,
    }),
  };
}

/** パレットの「一覧を絞る」。値一覧にいるときは「すべて」＋そのキーワード、それ以外は今のキーワードを置き換える（履歴を積む） */
export function narrowLibraryByKeyword(
  route: AppRoute,
  baseQuery: LibraryQuery,
  terms: readonly KeywordTerm[],
  heldKind: "works" | "value-list",
): Transition | null {
  if (heldKind === "value-list") {
    const query = withKeyword(EMPTY_QUERY, terms);
    if (!query.ok) return null;
    return enter(route, {
      folderId: ALL_SMART_FOLDER_ID,
      group: null,
      query: storedQuery(EMPTY_QUERY, query.query),
    });
  }
  const next = withKeyword(route.library.query ?? baseQuery, terms);
  if (!next.ok) return null;
  return setLibraryQuery(route, baseQuery, next.query, "push");
}

type WorkSelectionPatch = Pick<LibraryRoute, "selectedWorkId" | "workSelection">;

/** `selectedWorkId` だけで決まる選択（1件か未選択でアンカーはその作品）と同じか。同じなら route に保持しない */
function isDerivedSelection(selection: WorkSelection, selectedWorkId: string | null): boolean {
  const derived = singleWorkSelection(selectedWorkId);
  return (
    selection.ids.size === derived.ids.size &&
    selection.anchorId === derived.anchorId &&
    selection.cursorId === derived.cursorId
  );
}

/** 選択を next にする library の差分。1件なら `?work=` に載り、0件・2件以上なら外れる。アンカーとカーソルは
 *  `?work=` だけでは決まらないときに限り route が保持する。今と同じなら null */
function workSelectionPatch(library: LibraryRoute, next: WorkSelection): WorkSelectionPatch | null {
  const selectedWorkId = urlWorkIdOfSelection(next);
  const workSelection = isDerivedSelection(next, selectedWorkId) ? null : next;
  if (library.selectedWorkId === selectedWorkId && library.workSelection === workSelection) {
    return null;
  }
  return { selectedWorkId, workSelection };
}

/** 作品の選択の操作。履歴を積むのは、何も選んでいない状態から1件を選ぶときだけ（選択中の切り替え・解除・複数選択は置き換え） */
export function selectLibraryWorks(route: AppRoute, next: WorkSelection): Transition | null {
  const patch = workSelectionPatch(route.library, next);
  if (!patch) return null;
  return {
    route: withLibrary(route, patch),
    replace: !(route.library.selectedWorkId === null && patch.selectedWorkId !== null),
  };
}

/** ソートメニューでの変更。今の並びとして履歴エントリーへ書く。今見えている（解決済みの）並びと同じなら書かない */
export function setLibrarySort(
  route: AppRoute,
  sort: SortId,
  resolvedSort: SortId,
): Transition | null {
  if (sort === resolvedSort) return null;
  return { route: withLibrary(route, { sort }), replace: true };
}

/** 補正: 表示中のビューが次へ渡す並び（carryOut）を carriedSort に合わせ、検索条件が定義の検索条件と同じなら
 *  null（保存どおり）に戻す。入り直しの遷移は folders を知らず、ここで合わせた carriedSort を次のビューの解決に使う。
 *  carryOut は検索条件を読まず、null への補正は carriedSort を読まないので、補正は1回で止まる */
export function syncLibraryRoute(
  route: AppRoute,
  carryOut: SortId,
  savedQuery: LibraryQuery,
): LibraryRoute | null {
  const { library } = route;
  const query =
    library.query !== null && sameQuery(savedQuery, library.query) ? null : library.query;
  if (library.carriedSort === carryOut && query === library.query) return null;
  return { ...library, carriedSort: carryOut, query };
}

/** 値一覧の並びメニューでの変更。今の値の並びとして履歴エントリーへ書く */
export function setLibraryGroupSort(route: AppRoute, groupSort: GroupSortId): Transition | null {
  if (route.library.groupSort === groupSort) return null;
  return { route: withLibrary(route, { groupSort }), replace: true };
}

/** 選択中の作品を外す（補正） */
export function deselectLibraryWork(route: AppRoute): LibraryRoute | null {
  const { library } = route;
  return library.selectedWorkId === null ? null : { ...library, selectedWorkId: null };
}

/** 指定した作品が選択中のときだけ選択を外す（補正）。解除中に別の作品を選んでいたら動かさない */
export function deselectLibraryWorkIfSelected(
  route: AppRoute,
  workId: string,
): LibraryRoute | null {
  return route.library.selectedWorkId === workId
    ? { ...route.library, selectedWorkId: null }
    : null;
}

export function reshuffleLibrarySeed(route: AppRoute): Transition {
  return { route: withLibrary(route, { seed: createRandomSeed() }), replace: true };
}

/** 0件のとき、保存と違う条件（carried）だけを持って「すべて」で探す */
export function searchLibraryInAll(route: AppRoute, carried: LibraryQuery): Transition {
  return enter(route, {
    folderId: ALL_SMART_FOLDER_ID,
    group: null,
    query: storedQuery(EMPTY_QUERY, carried),
  });
}

/** グループの値の作品一覧から、そのスマートフォルダーの値一覧へ戻る。チップ・検索語・並びは保つ */
export function backToLibraryValueList(route: AppRoute): Transition | null {
  if (route.library.group === null) return null;
  return { route: withLibrary(route, { group: null, selectedWorkId: null }) };
}

/** 作品の選択を next に合わせる（補正）。履歴は積まない */
export function setLibraryWorkSelection(route: AppRoute, next: WorkSelection): LibraryRoute | null {
  const patch = workSelectionPatch(route.library, next);
  return patch && { ...route.library, ...patch };
}

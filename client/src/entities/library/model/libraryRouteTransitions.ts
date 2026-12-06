// Library の各操作が現在のrouteから次のrouteとpush/replaceを決める（ADR-0013・ADR-0031・ADR-0041）。
import {
  ALL_SMART_FOLDER_ID,
  createRandomSeed,
  isBuiltinPseudoTagKey,
  normalizeGroupValue,
  orderSelectedTags,
  parseBuiltinPseudoTag,
  type NormalizedTag,
  type SmartFolder,
  type GroupSortId,
  type SortId,
} from "@mimimilli/shared";
import type { RouteTransition } from "../../../shared/model/routeStore";
import { groupByKey } from "../../smart-folder/groupByKey";
import type { AppRoute, LibraryRoute } from "../../navigation/model/appRoute";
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

/** 組み込み擬似タグ（year等）は同じキーの既存選択を外してから追加する */
function appendTag(tags: NormalizedTag[], tag: NormalizedTag): NormalizedTag[] {
  const builtin = parseBuiltinPseudoTag(tag);
  const base =
    builtin && isBuiltinPseudoTagKey(builtin.key)
      ? tags.filter((t) => parseBuiltinPseudoTag(t)?.key !== builtin.key)
      : tags;
  return orderSelectedTags([...base, tag]);
}

function sameTags(a: readonly NormalizedTag[], b: readonly NormalizedTag[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index]);
}

/** 入り直し。今の並び（作品・値）を捨て、新しい seed にする。行き先が今のライブラリ画面と同じ場所なら
 *  履歴を積まず置き換える（サイドバーで開いている行を押し直す、など） */
function enter(
  route: AppRoute,
  patch: Pick<LibraryRoute, "folderId" | "group" | "selectedTags" | "q">,
): Transition {
  const { library } = route;
  const sameDestination =
    route.mode === "library" &&
    library.folderId === patch.folderId &&
    library.group === patch.group &&
    library.q === patch.q &&
    library.selectedWorkId === null &&
    sameTags(library.selectedTags, patch.selectedTags);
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

/** サイドバーからスマートフォルダーへ入る。チップと検索語は持ち越さない */
export function openLibraryFolder(route: AppRoute, folderId: string): Transition {
  return enter(route, { folderId, group: null, selectedTags: [], q: "" });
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
    const changed = next.groupByKey !== null;
    next = { ...next, groupByKey: key, workSelection: changed ? null : next.workSelection };
  }
  return next === library ? null : next;
}

/** サイドバーのクイックオーバーレイから、グループの値の作品一覧へ入る */
export function openLibraryGroupValue(
  route: AppRoute,
  folderId: string,
  group: string,
): Transition {
  return enter(route, { folderId, group, selectedTags: [], q: "" });
}

/** 開いているスマートフォルダーの値を選ぶ。値一覧からは作品一覧へ、作品一覧のパンくずからは
 *  兄弟の値へ移る。チップ・検索語・並びは保つ */
export function selectLibraryGroupValue(route: AppRoute, group: string): Transition | null {
  if (route.library.group === group) return null;
  return { route: withLibrary(route, { group, selectedWorkId: null }) };
}

/** プレビュー・作品ページなどでのタグの主クリック。常に「すべて」＋そのタグ（ADR-0041）。
 *  すでに「すべて」にいるときは並びと seed を保つ */
export function openLibraryTag(route: AppRoute, tag: NormalizedTag): Transition {
  if (route.library.folderId === ALL_SMART_FOLDER_ID) {
    return { route: withLibrary(route, { selectedTags: [tag], q: "", selectedWorkId: null }) };
  }
  return enter(route, { folderId: ALL_SMART_FOLDER_ID, group: null, selectedTags: [tag], q: "" });
}

/** タグの Ctrl+クリック・クイックオーバーレイの追加ボタン・「＋絞り込み」。今の一覧にチップを足す */
export function addLibraryTag(route: AppRoute, tag: NormalizedTag): Transition | null {
  const prev = route.library.selectedTags;
  if (prev.includes(tag) && route.mode === "library" && route.layer === null) return null;
  return {
    route: withLibrary(route, {
      selectedTags: prev.includes(tag) ? prev : appendTag(prev, tag),
      selectedWorkId: null,
    }),
  };
}

export function removeLibraryTag(route: AppRoute, tag: NormalizedTag): Transition {
  return {
    route: withLibrary(route, {
      selectedTags: route.library.selectedTags.filter((t) => t !== tag),
      selectedWorkId: null,
    }),
  };
}

export function clearLibraryTags(route: AppRoute): Transition {
  return { route: withLibrary(route, { selectedTags: [], selectedWorkId: null }) };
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

/** ソートメニューでの変更。今の並びとして履歴エントリーへ書く */
export function setLibrarySort(route: AppRoute, sort: SortId): Transition | null {
  if (route.library.sort === sort) return null;
  return { route: withLibrary(route, { sort }), replace: true };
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

/** 検索欄の入力。今の一覧で検索する（ライブラリの中なら履歴を置き換え、作品ページ・ファイルからは積む） */
export function setLibrarySearchQuery(route: AppRoute, q: string): Transition | null {
  if (route.library.q === q) return null;
  return { route: withLibrary(route, { q }), replace: route.mode === "library" };
}

/** 0件のとき、同じチップと検索語のまま「すべて」で探す */
export function searchLibraryInAll(route: AppRoute): Transition {
  const { selectedTags, q } = route.library;
  return enter(route, { folderId: ALL_SMART_FOLDER_ID, group: null, selectedTags, q });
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

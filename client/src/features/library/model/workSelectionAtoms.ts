// 作品一覧の選択（ADR-0045）の atom。単一選択は route の `?work=`、2件以上は route の複数選択が正で、
// どちらも route の遷移が寿命を決める（normalizeAppRoute）。
// nav を持たない部品（右クリックメニュー・ドラッグ元）も、これらを直接使える。

import { atom } from "jotai";
import {
  correctLibraryWorkSelectionAtom,
  selectLibraryWorksAtom,
} from "../../../entities/library/model/navigationActions";
import {
  libraryMultiWorkSelectionAtom,
  librarySelectedWorkIdAtom,
} from "../../../entities/library/model/navigationAtoms";
import {
  EMPTY_WORK_SELECTION,
  extendToWork,
  intersectWorkSelection,
  moveWorkCursor,
  selectAllWorks,
  selectOnlyWork,
  singleWorkSelection,
  toggleWork,
  type WorkSelection,
} from "../../../entities/library/workSelection";

/** 今の選択。複数選択があればそれ、無ければ `?work=` の1件 */
export const workSelectionAtom = atom<WorkSelection>((get) => {
  const multi = get(libraryMultiWorkSelectionAtom);
  return multi ?? singleWorkSelection(get(librarySelectedWorkIdAtom));
});

/** 選択している作品の数。数が変わらない選択の移動では新しい値にならない */
export const workSelectionCountAtom = atom((get) => get(workSelectionAtom).ids.size);

/** 2件以上選んでいるか */
export const workSelectionIsMultiAtom = atom((get) => get(libraryMultiWorkSelectionAtom) !== null);

/** 選択を丸ごと置き換える。1件なら `?work=` に載り、0件・2件以上なら外れる。
 *  replaceHistory なら履歴を積まず、集中モードの層も動かさない */
export const replaceWorkSelectionAtom = atom(
  null,
  (_get, set, next: WorkSelection, replaceHistory: boolean = false) => {
    set(replaceHistory ? correctLibraryWorkSelectionAtom : selectLibraryWorksAtom, next);
  },
);

export const clearWorkSelectionAtom = atom(null, (_get, set) => {
  set(replaceWorkSelectionAtom, EMPTY_WORK_SELECTION);
});

/** ids を全部選ぶ。focusedId はフォーカス中の作品で、カーソルとアンカーにする */
export const selectAllWorkSelectionAtom = atom(
  null,
  (get, set, ids: readonly string[], focusedId: string | null = null) => {
    set(replaceWorkSelectionAtom, selectAllWorks(get(workSelectionAtom), ids, focusedId));
  },
);

export const selectOnlyWorkAtom = atom(null, (_get, set, id: string) => {
  set(replaceWorkSelectionAtom, selectOnlyWork(id));
});

/** 2件以上から1件に減るときは、`?work=` の更新で履歴を積まない */
export const toggleWorkSelectionAtom = atom(null, (get, set, id: string) => {
  const current = get(workSelectionAtom);
  set(replaceWorkSelectionAtom, toggleWork(current, id), current.ids.size >= 2);
});

/** アンカーから id までを order の並びで選び直す */
export const extendWorkSelectionAtom = atom(
  null,
  (get, set, order: readonly string[], id: string) => {
    const current = get(workSelectionAtom);
    set(replaceWorkSelectionAtom, extendToWork(current, order, id), current.ids.size >= 2);
  },
);

/** カーソルとアンカーを選択の中の id へ移す。選んでいる作品は変えない */
export const moveWorkSelectionCursorAtom = atom(null, (get, set, id: string) => {
  const current = get(workSelectionAtom);
  const next = moveWorkCursor(current, id);
  if (next !== current) set(replaceWorkSelectionAtom, next, true);
});

/** 2件以上の選択を、今も存在する作品（known）との積にする。単一選択は `?work=` が正のまま触らない */
export const reconcileWorkSelectionAtom = atom(null, (get, set, known: ReadonlySet<string>) => {
  const current = get(workSelectionAtom);
  if (current.ids.size < 2) return;
  const next = intersectWorkSelection(current, known);
  if (next !== current) set(replaceWorkSelectionAtom, next, true);
});

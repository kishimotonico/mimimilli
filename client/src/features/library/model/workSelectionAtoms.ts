// 作品一覧の選択（ADR-0045）の atom。単一選択の正は URL の `?work=`、2件以上はここの状態。
// nav を持たない部品（右クリックメニュー・ドラッグ元）も、これらを直接使える。

import { atom } from "jotai";
import {
  correctLibrarySelectedWorkAtom,
  selectLibraryWorkAtom,
} from "../../../entities/library/model/navigationActions";
import { libraryRouteAtom } from "../../../entities/library/model/navigationAtoms";
import {
  EMPTY_WORK_SELECTION,
  extendToWork,
  intersectWorkSelection,
  moveWorkCursor,
  resolveWorkSelection,
  selectAllWorks,
  selectOnlyWork,
  toggleWork,
  urlWorkIdOfSelection,
  type WorkSelection,
} from "./workSelection";

/** 保持している状態。`?work=` と食い違うことがあるので、読むときは workSelectionAtom を使う */
export const workSelectionStateAtom = atom<WorkSelection>(EMPTY_WORK_SELECTION);

/** 今の選択。`?work=` と突き合わせて解決済み */
export const workSelectionAtom = atom((get) =>
  resolveWorkSelection(get(workSelectionStateAtom), get(libraryRouteAtom).selectedWorkId),
);

/** 選択している作品の数。数が変わらない選択の移動では新しい値にならない */
export const workSelectionCountAtom = atom((get) => get(workSelectionAtom).ids.size);

/** 2件以上選んでいるか */
export const workSelectionIsMultiAtom = atom((get) => get(workSelectionCountAtom) >= 2);

/** 選択を丸ごと置き換える。1件なら `?work=` に載り、0件・2件以上なら外れる。
 *  replaceHistory なら `?work=` の更新で履歴を積まない */
export const replaceWorkSelectionAtom = atom(
  null,
  (_get, set, next: WorkSelection, replaceHistory: boolean = false) => {
    set(workSelectionStateAtom, next);
    set(
      replaceHistory ? correctLibrarySelectedWorkAtom : selectLibraryWorkAtom,
      urlWorkIdOfSelection(next),
    );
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

/** 保持している複数選択を捨てる。`?work=` の単一選択はそのまま残る */
export const resetWorkSelectionAtom = atom(null, (_get, set) => {
  set(workSelectionStateAtom, EMPTY_WORK_SELECTION);
});

// 作品一覧の選択を、一覧の外（右クリックメニュー・ドロップなど）からも使える形で束ねる（ADR-0045）。
// 単一選択の正は URL の `?work=`、2件以上は workSelectionStateAtom。

import { useCallback, useEffect, useMemo } from "react";
import { useAtom, useSetAtom } from "jotai";
import { useLatest } from "../../../shared/lib/useLatest";
import { workSelectionStateAtom } from "./atoms";
import {
  EMPTY_WORK_SELECTION,
  extendToWork,
  intersectWorkSelection,
  resolveWorkSelection,
  selectAllWorks,
  selectOnlyWork,
  toggleWork,
  urlWorkIdOfSelection,
  type WorkSelection,
} from "./workSelection";
import type { ReadyLibraryNavigation } from "./useLibraryNavigation";

export type WorkSelectionNav = Pick<ReadyLibraryNavigation, "selectedWorkId" | "selectWork">;

export interface WorkSelectionApi {
  selection: WorkSelection;
  /** 選択している作品の数 */
  count: number;
  /** 選択を丸ごと置き換える。1件なら `?work=` に載り、0件・2件以上なら外れる */
  replace: (next: WorkSelection) => void;
  /** 解除する（`?work=` も外す） */
  clear: () => void;
  /** ids を全部選ぶ。呼ぶ時点の ids で決まる */
  selectAll: (ids: readonly string[]) => void;
  /** 作品を1件に選び直す（右ペインも開く） */
  selectOnly: (id: string) => void;
  toggle: (id: string) => void;
  /** アンカーから id までを order の並びで選び直す */
  extendTo: (order: readonly string[], id: string) => void;
}

export function useWorkSelection(nav: WorkSelectionNav): WorkSelectionApi {
  const [state, setState] = useAtom(workSelectionStateAtom);
  const { selectedWorkId, selectWork } = nav;
  const selection = useMemo(
    () => resolveWorkSelection(state, selectedWorkId),
    [state, selectedWorkId],
  );

  useEffect(() => {
    if (selection !== state) setState(selection);
  }, [selection, state, setState]);

  const latest = useLatest({ selection, selectWork });

  const apply = useCallback(
    (next: WorkSelection) => {
      setState(next);
      latest.current.selectWork(urlWorkIdOfSelection(next));
    },
    [latest, setState],
  );

  const actions = useMemo(
    () => ({
      replace: apply,
      clear: () => apply(EMPTY_WORK_SELECTION),
      selectAll: (ids: readonly string[]) => apply(selectAllWorks(latest.current.selection, ids)),
      selectOnly: (id: string) => apply(selectOnlyWork(id)),
      toggle: (id: string) => apply(toggleWork(latest.current.selection, id)),
      extendTo: (order: readonly string[], id: string) =>
        apply(extendToWork(latest.current.selection, order, id)),
    }),
    [apply, latest],
  );

  return useMemo(
    () => ({ selection, count: selection.ids.size, ...actions }),
    [selection, actions],
  );
}

/** 選択を、今も存在する作品との積にする。2件以上の選択だけが対象で、単一選択は URL が正のまま */
export function useReconcileWorkSelection(
  api: Pick<WorkSelectionApi, "selection" | "replace">,
  knownIds: ReadonlySet<string> | undefined,
): void {
  const { selection, replace } = api;
  useEffect(() => {
    if (knownIds === undefined || selection.ids.size < 2) return;
    const next = intersectWorkSelection(selection, knownIds);
    if (next !== selection) replace(next);
  }, [selection, knownIds, replace]);
}

/** key が変わったとき・ライブラリの一覧を離れたときに、複数選択を捨てる。
 *  URL の `?work=` の単一選択はそのまま残る */
export function useResetWorkSelectionOn(key: string): void {
  const setState = useSetAtom(workSelectionStateAtom);
  useEffect(() => {
    setState(EMPTY_WORK_SELECTION);
  }, [key, setState]);
  useEffect(() => () => setState(EMPTY_WORK_SELECTION), [setState]);
}

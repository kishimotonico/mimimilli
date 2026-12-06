import { useMemo, type ReactNode } from "react";
import { atom } from "jotai";
import {
  LibraryActionsContext,
  LibraryPendingContext,
  LibraryViewStateAtomContext,
} from "../../../src/entities/library/model/libraryNavigationContext";
import type { LibraryViewState } from "../../../src/entities/library/model/libraryViewState";
import type { LibraryViewActions } from "../../../src/entities/library/model/libraryNavigationHooks";

/** 状態と操作を固定値で配る。LibraryNavigationProvider を介さずに部品を単体で描くとき用 */
export function LibraryNavigationStub({
  state,
  actions,
  isPending = false,
  children,
}: {
  state: LibraryViewState;
  actions: LibraryViewActions;
  isPending?: boolean;
  children?: ReactNode;
}) {
  const stateAtom = useMemo(() => atom(state), [state]);
  return (
    <LibraryActionsContext.Provider value={actions}>
      <LibraryPendingContext.Provider value={isPending}>
        <LibraryViewStateAtomContext.Provider value={stateAtom}>
          {children}
        </LibraryViewStateAtomContext.Provider>
      </LibraryPendingContext.Provider>
    </LibraryActionsContext.Provider>
  );
}

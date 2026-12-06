import { createContext } from "react";
import type { Atom } from "jotai";
import type { LibraryViewState } from "./libraryViewState";
import type { LibraryViewActions } from "./libraryNavigationHooks";

/** 参照が変わらない。操作だけを使う部品は状態の変化で描き直されない */
export const LibraryActionsContext = createContext<LibraryViewActions | null>(null);

/** startTransition の途中か。一覧を薄く表示するかの判断にだけ読む */
export const LibraryPendingContext = createContext(false);

/** 状態の atom。スマートフォルダー一覧が変わったときだけ別の atom になる */
export const LibraryViewStateAtomContext = createContext<Atom<LibraryViewState> | null>(null);

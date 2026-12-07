import { useEffect } from "react";
import { useSetAtom } from "jotai";
import type { SortId } from "@mimimilli/shared";
import { shallowEqual } from "../../../shared/lib/shallowEqual";
import { writeLastSort } from "../lastSort";
import { useLibraryViewSelect } from "../model/libraryNavigationHooks";
import type { LibraryViewState } from "../model/libraryViewState";
import { syncCarriedSortAtom } from "../model/navigationActions";

interface CarriedSort {
  /** 表示中のビューが次へ渡す並び */
  carryOut: SortId;
  /** route が持っている引き継いだ並び */
  carriedSort: SortId;
  /** 最後に使った並びとして残す並び。作品一覧で固定でないときだけ持つ */
  lastSort: SortId | null;
}

function selectCarriedSort(state: LibraryViewState): CarriedSort | null {
  if (state.foldersStatus !== "ready") return null;
  const { view } = state;
  return {
    carryOut: view.carryOut,
    carriedSort: view.carriedSort,
    lastSort: view.kind === "works" && !view.sortFixed ? view.sort : null,
  };
}

function sameCarriedSort(a: CarriedSort | null, b: CarriedSort | null): boolean {
  return a === null || b === null ? a === b : shallowEqual(a, b);
}

/** 表示中のビューが次へ渡す並びを route の carriedSort に合わせ、最後に使った並びを localStorage へ残す。
 *  入り直しは folders を知らないので、次のビューの解決はここで合わせた carriedSort を読む */
export function CarriedSortSync() {
  const state = useLibraryViewSelect(selectCarriedSort, sameCarriedSort);
  const sync = useSetAtom(syncCarriedSortAtom);
  const carryOut = state?.carryOut ?? null;
  const carriedSort = state?.carriedSort ?? null;
  const lastSort = state?.lastSort ?? null;

  useEffect(() => {
    if (carryOut !== null && carryOut !== carriedSort) sync(carryOut);
  }, [carryOut, carriedSort, sync]);

  useEffect(() => {
    if (lastSort !== null) writeLastSort(lastSort);
  }, [lastSort]);

  return null;
}

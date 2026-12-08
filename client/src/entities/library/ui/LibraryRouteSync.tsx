import { useEffect } from "react";
import { useSetAtom } from "jotai";
import type { LibraryQuery, SortId } from "@mimimilli/shared";
import { shallowEqual } from "../../../shared/lib/shallowEqual";
import { writeLastSort } from "../lastSort";
import { useLibraryViewSelect } from "../model/libraryNavigationHooks";
import type { LibraryViewState } from "../model/libraryViewState";
import { syncLibraryRouteAtom } from "../model/navigationActions";

interface RouteSync {
  /** 表示中のビューが次へ渡す並び。folders が揃うまでは null */
  carryOut: SortId | null;
  /** route が持っている引き継いだ並び */
  carriedSort: SortId | null;
  /** 定義の検索条件。route の検索条件が同じなら null に戻す。folders が揃うまでは null */
  savedQuery: LibraryQuery | null;
  /** route が検索条件を持つが、定義の検索条件と同じ */
  queryRedundant: boolean;
  /** 最後に使った並びとして残す並び。作品一覧で固定でないときだけ持つ */
  lastSort: SortId | null;
}

const NOT_READY: RouteSync = {
  carryOut: null,
  carriedSort: null,
  savedQuery: null,
  queryRedundant: false,
  lastSort: null,
};

function selectRouteSync(state: LibraryViewState): RouteSync | null {
  if (state.foldersStatus !== "ready") return null;
  const { view } = state;
  return {
    carryOut: view.carryOut,
    carriedSort: view.carriedSort,
    savedQuery: view.folder.query,
    queryRedundant: view.queryRedundant,
    lastSort: view.kind === "works" && !view.sortFixed ? view.sort : null,
  };
}

function sameRouteSync(a: RouteSync | null, b: RouteSync | null): boolean {
  return a === null || b === null ? a === b : shallowEqual(a, b);
}

/** 表示中のビューに route を合わせる補正（carriedSort と、保存どおりの検索条件の null）と、最後に使った並びの記憶。
 *  入り直しは folders を知らないので、次のビューの解決はここで合わせた値を読む。補正は1回で止まる */
export function LibraryRouteSync() {
  const state = useLibraryViewSelect(selectRouteSync, sameRouteSync);
  const sync = useSetAtom(syncLibraryRouteAtom);
  const { carryOut, carriedSort, savedQuery, queryRedundant, lastSort } = state ?? NOT_READY;

  useEffect(() => {
    if (carryOut === null || savedQuery === null) return;
    if (carryOut !== carriedSort || queryRedundant) sync(carryOut, savedQuery);
  }, [carryOut, carriedSort, savedQuery, queryRedundant, sync]);

  useEffect(() => {
    if (lastSort !== null) writeLastSort(lastSort);
  }, [lastSort]);

  return null;
}

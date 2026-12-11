import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ALL_SMART_FOLDER_ID,
  EMPTY_QUERY,
  INITIAL_SORT,
  parseKeyword,
  type KeywordTerm,
} from "@mimimilli/shared";
import { getLibraryLookup, getLibraryWorks } from "../../../entities/library/api";
import { LIBRARY_QUERY_KEYS } from "../../../entities/library/queryKeys";
import { playlistsQueryOptions } from "../../../entities/playlist/queryOptions";
import { withKeyword } from "../../../entities/library/model/queryEdits";
import { useLibraryViewState } from "../../../entities/library/model/libraryNavigationHooks";
import {
  buildCandidates,
  lookupTermOf,
  type NarrowInfo,
  type PaletteGroup,
} from "./paletteCandidates";

/** 打つのが止まってから口を引くまでの待ち */
export const PALETTE_DEBOUNCE_MS = 120;
const EMPTY_TERMS: KeywordTerm[] = [];

interface Shown {
  /** この候補を引いた語（打った文字列） */
  text: string;
  groups: PaletteGroup[];
  error: boolean;
}

export interface PaletteSearch {
  /** 画面に出している候補。口の結果がそろってから1度に差し替わる */
  shown: Shown;
  /** 入力と候補がずれている間（出し直しの待ち・変換中）。前の候補を薄く出す */
  stale: boolean;
  /** 引く語（settled）が変わって候補を差し替えた回数。選択を先頭へ戻す印（同じ語のまま中身が新しくなっただけでは増えない） */
  version: number;
  /** Ctrl+Enter で足す先の名前（保持している一覧。値を選んでいれば「CV別 › 霧島レイ」）。一覧が読み込めていなければ null */
  heldLabel: string | null;
}

/**
 * パレットの候補の引き直し。入力が止まって 120ms（変換中は確定まで）で、タグ・作品（lookup）と「一覧を絞る」の件数を同時に引き、
 * ビューと口の結果がそろってから1度に出し直す。出し直すまでは前の候補を出したまま。
 */
export function usePaletteSearch(text: string, composing: boolean): PaletteSearch {
  const viewState = useLibraryViewState();
  const folders = viewState.foldersStatus === "ready" ? viewState.folders : null;
  const view = viewState.foldersStatus === "ready" ? viewState.view : null;

  const playlists = useQuery(playlistsQueryOptions);

  const [settled, setSettled] = useState(text);
  const wasComposing = useRef(false);
  useEffect(() => {
    if (composing) {
      wasComposing.current = true;
      return;
    }
    const delay = wasComposing.current ? 0 : PALETTE_DEBOUNCE_MS;
    wasComposing.current = false;
    const timer = setTimeout(() => setSettled(text), delay);
    return () => clearTimeout(timer);
  }, [text, composing]);

  const terms = useMemo(() => parseKeyword(settled), [settled]);
  const term = lookupTermOf(terms);

  const lookup = useQuery({
    queryKey: LIBRARY_QUERY_KEYS.lookup(term ?? ""),
    queryFn: ({ signal }) => getLibraryLookup(term!, { signal }),
    enabled: term !== null,
  });

  // 一覧を絞る先と、その件数。値一覧からは「すべて」を絞る
  const narrowTarget = useMemo(() => {
    if (view === null || terms.length === 0) return null;
    const base = view.kind === "value-list" ? EMPTY_QUERY : view.query;
    const query = withKeyword(base, terms);
    if (!query.ok) return null;
    const group =
      view.kind === "works" && view.group !== null && view.groupBy !== null
        ? { by: view.groupBy, value: view.group }
        : undefined;
    return { query: query.query, group, kind: view.kind };
  }, [view, terms]);
  const countBody = narrowTarget && {
    query: narrowTarget.query,
    ...(narrowTarget.group ? { group: narrowTarget.group } : {}),
    sort: INITIAL_SORT,
    page: 1,
    limit: 0,
  };
  const count = useQuery({
    queryKey: LIBRARY_QUERY_KEYS.count(countBody ?? {}),
    queryFn: ({ signal }) => getLibraryWorks(countBody!, { signal }),
    select: (page) => page.total,
    enabled: countBody !== null,
  });

  const recent = useQuery({
    queryKey: LIBRARY_QUERY_KEYS.works({ palette: "recent" }),
    queryFn: ({ signal }) =>
      getLibraryWorks({ query: EMPTY_QUERY, sort: "last-played", page: 1, limit: 5 }, { signal }),
    select: (page) => page.items,
    enabled: terms.length === 0,
  });

  const destination =
    view === null
      ? ""
      : view.kind === "value-list"
        ? (folders?.find((folder) => folder.id === ALL_SMART_FOLDER_ID)?.name ?? "すべて")
        : view.group !== null
          ? `${view.folder.name} › ${view.group}`
          : view.folder.name;

  const settledDone = (state: { isPending: boolean; fetchStatus: string }) =>
    !state.isPending || state.fetchStatus === "idle";
  const lookupDone = term === null || settledDone(lookup);
  const countDone = countBody === null || settledDone(count);
  const recentDone = terms.length > 0 || settledDone(recent);
  const ready = lookupDone && countDone && recentDone;
  const failed =
    (term !== null && lookup.isError) ||
    (countBody !== null && count.isError) ||
    (terms.length === 0 && recent.isError);

  const narrow: NarrowInfo = {
    destination,
    count: count.data ?? null,
    // 語が組めない（11語など）ときも行は出し、Enter で理由を知らせる
    enabled: view !== null && terms.length > 0,
  };
  const built = useMemo(
    () =>
      buildCandidates({
        terms: terms.length > 0 ? terms : EMPTY_TERMS,
        folders,
        playlists: playlists.data ?? null,
        lookup: term !== null ? (lookup.data ?? null) : null,
        narrow,
        recent: terms.length === 0 ? (recent.data ?? []) : [],
      }),
    // narrow は毎回組み直すので、中身の値で見る
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      terms,
      folders,
      playlists.data,
      term,
      lookup.data,
      narrow.destination,
      narrow.count,
      narrow.enabled,
      recent.data,
    ],
  );

  const [shown, setShown] = useState<Shown>(() => ({
    text: settled,
    groups: built,
    error: false,
  }));
  const [version, setVersion] = useState(0);
  const shownText = useRef(settled);
  useLayoutEffect(() => {
    if (!ready) return;
    if (shownText.current !== settled) {
      shownText.current = settled;
      setVersion((current) => current + 1);
    }
    setShown({ text: settled, groups: built, error: failed });
  }, [ready, built, settled, failed]);

  const heldLabel =
    view === null
      ? null
      : view.kind === "works" && view.group !== null
        ? `${view.folder.name} › ${view.group}`
        : view.folder.name;
  return { shown, stale: text !== shown.text || composing, version, heldLabel };
}

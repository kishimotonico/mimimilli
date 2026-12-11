import { useCallback, useRef, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Work } from "@mimimilli/shared";
import { WORK_QUERY_KEYS } from "../../../entities/work/queryKeys";

export interface CachedTitles {
  work: string;
  /** トラック ID → 題。全構成のトラック */
  tracks: ReadonlyMap<string, string>;
}

function titlesOf(work: Work): CachedTitles {
  return {
    work: work.title,
    tracks: new Map(
      work.variants.flatMap((variant) => variant.tracks.map((track) => [track.id, track.title])),
    ),
  };
}

const EMPTY: ReadonlyMap<string, CachedTitles> = new Map();

/**
 * 詳細キャッシュにある作品の題とトラックの題。無い作品は取りに行かない。
 * 購読はキャッシュ全体に1つで、作品の詳細が変わったときだけ作り直す
 */
export function useCachedTitles(workIds: readonly string[]): ReadonlyMap<string, CachedTitles> {
  const queryClient = useQueryClient();
  const last = useRef<{
    workIds: readonly string[];
    works: (Work | undefined)[];
    titles: ReadonlyMap<string, CachedTitles>;
  } | null>(null);

  const subscribe = useCallback(
    (onChange: () => void) =>
      queryClient.getQueryCache().subscribe((event) => {
        if (event.query.queryKey[0] === WORK_QUERY_KEYS.detail(null)[0]) onChange();
      }),
    [queryClient],
  );
  const getSnapshot = useCallback(() => {
    const works = workIds.map((workId) =>
      queryClient.getQueryData<Work>(WORK_QUERY_KEYS.detail(workId)),
    );
    const previous = last.current;
    if (
      previous?.workIds === workIds &&
      works.every((work, index) => work === previous.works[index])
    ) {
      return previous.titles;
    }
    const titles = works.some(Boolean)
      ? new Map(works.flatMap((work) => (work ? [[work.id, titlesOf(work)] as const] : [])))
      : EMPTY;
    last.current = { workIds, works, titles };
    return titles;
  }, [queryClient, workIds]);

  return useSyncExternalStore(subscribe, getSnapshot);
}

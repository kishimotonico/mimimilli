import { useQueries } from "@tanstack/react-query";
import type { Work } from "@mimimilli/shared";
import { workDetailQueryOptions } from "../../../entities/work/workDetailQueryOptions";

function combine(results: { data: Work | undefined }[]): ReadonlyMap<string, Work> {
  const works = new Map<string, Work>();
  for (const { data } of results) if (data) works.set(data.id, data);
  return works;
}

/** 詳細キャッシュにある作品だけを読む。無い作品は取りに行かない */
export function useCachedWorks(workIds: readonly string[]): ReadonlyMap<string, Work> {
  return useQueries({
    queries: workIds.map((workId) => ({ ...workDetailQueryOptions(workId), enabled: false })),
    combine,
  });
}

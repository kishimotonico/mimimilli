import {
  toWorkExpansion,
  type ExpansionSource,
  type WorkExpansion,
  type WorkExpansionRequest,
} from "@mimimilli/shared";

/** 同じ作品は1回だけ読む */
export function expandRequestedWorks(
  requests: WorkExpansionRequest["works"],
  readWork: (workId: string) => ExpansionSource | null,
): WorkExpansion[] {
  const works = new Map<string, ExpansionSource | null>();
  return requests.map(({ workId, variant }) => {
    if (!works.has(workId)) works.set(workId, readWork(workId));
    const work = works.get(workId);
    return work ? toWorkExpansion(work, variant) : { workId, found: false };
  });
}

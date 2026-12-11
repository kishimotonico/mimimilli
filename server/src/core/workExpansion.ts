import {
  toWorkExpansion,
  type ExpansionSource,
  type Work,
  type WorkExpansion,
  type WorkExpansionRequest,
} from "@mimimilli/shared";

/** 展開とプレイリストの表示に要る、作品の読み出し結果 */
export type ReadableWork = ExpansionSource & Pick<Work, "tags">;

/**
 * 作品 ID の集合から、読めた作品をまとめて引く。読めなかった ID（catalog に無い・保存値が読めない）は結果に入れない。
 * 問い合わせは作品ごとに回さず、IN 句の上限ごとのまとまりで引く
 */
export type WorkReader = (workIds: readonly string[]) => ReadonlyMap<string, ReadableWork>;

export function expandRequestedWorks(
  requests: WorkExpansionRequest["works"],
  readWorks: WorkReader,
): WorkExpansion[] {
  const works = readWorks([...new Set(requests.map((request) => request.workId))]);
  return requests.map(({ workId, variant }) => {
    const work = works.get(workId);
    return work ? toWorkExpansion(work, variant) : { workId, found: false };
  });
}

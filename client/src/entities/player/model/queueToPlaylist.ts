// キューをプレイリストの項目へ畳む（ADR-0053「UI: 足す入口」）。React に依存しない。

import type { ItemRef } from "@mimimilli/shared";
import type { QueueEntry, TrackQueueEntry } from "./queue";

export interface QueueSnapshotItems {
  refs: ItemRef[];
  /** 項目にできなかったファイルの数 */
  skippedFiles: number;
}

/** 同じ groupId の行が、1番から最後（final）まで欠けずに順に続いているか */
function isWholeRun(run: readonly TrackQueueEntry[]): boolean {
  const last = run[run.length - 1];
  return (
    last?.whole?.final === true &&
    run.every((entry) => entry.whole?.isDefaultVariant === true) &&
    run.every((entry, index) => entry.label.number === index + 1)
  );
}

/**
 * 並びの順に、続いた同じ groupId の行ごとに見る。まるごと揃っていれば作品の項目を1つ、
 * そうでなければ（途中から・欠け・単独のトラック）トラックの項目を1つずつにする。ファイルは入れず数える
 */
export function queueToPlaylistItems(entries: readonly QueueEntry[]): QueueSnapshotItems {
  const refs: ItemRef[] = [];
  let skippedFiles = 0;
  let index = 0;
  while (index < entries.length) {
    const entry = entries[index]!;
    if (entry.kind === "file") {
      skippedFiles += 1;
      index += 1;
      continue;
    }
    const groupId = entry.whole?.groupId ?? null;
    const run: TrackQueueEntry[] = [entry];
    if (groupId !== null) {
      for (let next = index + 1; next < entries.length; next += 1) {
        const candidate = entries[next]!;
        if (candidate.kind !== "track" || candidate.whole?.groupId !== groupId) break;
        run.push(candidate);
      }
    }
    if (groupId !== null && isWholeRun(run)) {
      refs.push({ kind: "work", workId: entry.workId });
    } else {
      for (const track of run) {
        refs.push({ kind: "track", workId: track.workId, trackId: track.trackId });
      }
    }
    index += run.length;
  }
  return { refs, skippedFiles };
}

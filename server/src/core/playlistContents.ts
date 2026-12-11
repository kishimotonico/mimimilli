import {
  extractCircleName,
  sumTrackDurations,
  toWorkExpansion,
  type ItemRef,
  type PlaylistContents,
  type PlaylistDetail,
  type PlaylistItemState,
  type PlaylistItemView,
} from "@mimimilli/shared";
import type { ReadableWork, WorkReader } from "./workExpansion.ts";

function workState(work: ReadableWork): PlaylistItemState {
  if (work.status === "missing") return "work_missing";
  return work.status === "error" ? "work_error" : "ok";
}

function viewOf(
  base: Pick<PlaylistItemView, "id" | "addedAt" | "ref">,
  work: ReadableWork | undefined,
): PlaylistItemView {
  if (!work) {
    return {
      ...base,
      state: "unknown_work",
      work: null,
      trackCount: null,
      durationSec: null,
      track: null,
    };
  }
  const facts = {
    title: work.title,
    circleName: extractCircleName(work.tags),
    coverVersion: work.cover?.version ?? null,
  };
  const { ref } = base;
  if (ref.kind === "work") {
    const { tracks } = toWorkExpansion(work, { kind: "default" });
    return {
      ...base,
      state: workState(work),
      work: facts,
      trackCount: tracks.length,
      durationSec: tracks.length > 0 ? sumTrackDurations(tracks) : null,
      track: null,
    };
  }
  const found = toWorkExpansion(work, { kind: "tracks", trackIds: [ref.trackId] }).tracks[0];
  const state = workState(work);
  return {
    ...base,
    state: state === "ok" && !found ? "track_missing" : state,
    work: facts,
    trackCount: null,
    durationSec: found?.durationSec ?? null,
    track: found ? { title: found.title, number: found.number } : null,
  };
}

function workIdsOf(refs: readonly ItemRef[]): string[] {
  return [...new Set(refs.map((ref) => ref.workId))];
}

/** 項目ごとに、展開と同じ規則で作品・トラックの事実を付ける。作品は1回のまとめ読みで引く */
export function toPlaylistContents(
  detail: PlaylistDetail,
  readWorks: WorkReader,
): PlaylistContents {
  const works = readWorks(workIdsOf(detail.items.map((item) => item.ref)));
  return {
    ...detail,
    items: detail.items.map((item) => viewOf(item, works.get(item.ref.workId))),
  };
}

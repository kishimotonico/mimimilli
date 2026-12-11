import {
  extractCircleName,
  sumTrackDurations,
  toWorkExpansion,
  type ExpansionTrack,
  type ItemRef,
  type PlaylistContents,
  type PlaylistDetail,
  type PlaylistItemState,
  type PlaylistItemView,
} from "@mimimilli/shared";
import type { ReadableWork, WorkReader } from "./workExpansion.ts";

/** 作品1つぶんの展開。詳細を1回取るあいだ、その作品の行どうしで共有する */
interface WorkFacts {
  work: ReadableWork;
  defaultTracks: ExpansionTrack[];
  requested: ReadonlyMap<string, ExpansionTrack>;
}

function workState(work: ReadableWork): PlaylistItemState {
  if (work.status === "missing") return "work_missing";
  return work.status === "error" ? "work_error" : "ok";
}

function factsOf(work: ReadableWork, trackIds: readonly string[]): WorkFacts {
  const requested =
    trackIds.length === 0
      ? []
      : toWorkExpansion(work, { kind: "tracks", trackIds: [...new Set(trackIds)] }).tracks;
  return {
    work,
    defaultTracks: toWorkExpansion(work, { kind: "default" }).tracks,
    requested: new Map(requested.map((track) => [track.id, track])),
  };
}

function viewOf(
  base: Pick<PlaylistItemView, "id" | "addedAt" | "ref">,
  facts: WorkFacts | undefined,
): PlaylistItemView {
  if (!facts) {
    return {
      ...base,
      state: "unknown_work",
      work: null,
      trackCount: null,
      durationSec: null,
      track: null,
    };
  }
  const { work, defaultTracks } = facts;
  const workFacts = {
    title: work.title,
    circleName: extractCircleName(work.tags),
    coverVersion: work.cover?.version ?? null,
  };
  const { ref } = base;
  const state = workState(work);
  if (ref.kind === "work") {
    return {
      ...base,
      state: state === "ok" && defaultTracks.length === 0 ? "no_tracks" : state,
      work: workFacts,
      trackCount: defaultTracks.length,
      durationSec: defaultTracks.length > 0 ? sumTrackDurations(defaultTracks) : null,
      track: null,
    };
  }
  const found = facts.requested.get(ref.trackId);
  return {
    ...base,
    state: state === "ok" && !found ? "track_missing" : state,
    work: workFacts,
    trackCount: null,
    durationSec: found?.durationSec ?? null,
    track: found ? { title: found.title, number: found.number } : null,
  };
}

function trackIdsByWork(refs: readonly ItemRef[]): Map<string, string[]> {
  const byWork = new Map<string, string[]>();
  for (const ref of refs) {
    const ids = byWork.get(ref.workId) ?? [];
    if (ref.kind === "track") ids.push(ref.trackId);
    byWork.set(ref.workId, ids);
  }
  return byWork;
}

/** 項目ごとに、展開と同じ規則で作品・トラックの事実を付ける。作品は1回のまとめ読みで引き、展開は作品ごとに1回 */
export function toPlaylistContents(
  detail: PlaylistDetail,
  readWorks: WorkReader,
): PlaylistContents {
  const byWork = trackIdsByWork(detail.items.map((item) => item.ref));
  const works = readWorks([...byWork.keys()]);
  const facts = new Map<string, WorkFacts>();
  for (const [workId, trackIds] of byWork) {
    const work = works.get(workId);
    if (work) facts.set(workId, factsOf(work, trackIds));
  }
  return {
    ...detail,
    items: detail.items.map((item) => viewOf(item, facts.get(item.ref.workId))),
  };
}

import type { Resume } from "@mimimilli/shared";
import type { CheckpointReason, PlaybackEvent } from "./playbackIO";

/** at は出来事の時刻。server はこの時刻で新旧を決めるので、書き込みは何回・どの順で届いてもよい */
export type RecordWrite =
  | { type: "lastPlayed"; workId: string; at: string }
  | { type: "resume"; workId: string; at: string; resume: Resume; reason: CheckpointReason }
  | { type: "completed"; workId: string; at: string };

/** 出来事から、server へ書く記録を決める。見るのは出来事の項目1つだけ */
export function recordWrites(event: PlaybackEvent, at: string): RecordWrite[] {
  switch (event.type) {
    case "entered":
      return event.track.kind === "work"
        ? [{ type: "lastPlayed", workId: event.track.entry.workId, at }]
        : [];
    case "checkpoint": {
      const { track } = event;
      if (track.kind !== "work" || track.entry.whole === null) return [];
      return [
        {
          type: "resume",
          workId: track.entry.workId,
          at,
          resume: {
            variantId: track.variantId,
            trackId: track.entry.trackId,
            offsetSec: event.positionSec,
          },
          reason: event.reason,
        },
      ];
    }
    case "finished": {
      // 聴了は、先頭から・続きからで始めたまとまりの最後のトラックを聴き終えたときだけ
      const { track } = event;
      const whole = track.kind === "work" ? track.entry.whole : null;
      return track.kind === "work" && whole?.final && whole.startedFrom !== "track"
        ? [{ type: "completed", workId: track.entry.workId, at }]
        : [];
    }
    case "trackFailed":
    case "unplayableSkipped":
    case "queueChanged":
      return [];
  }
}

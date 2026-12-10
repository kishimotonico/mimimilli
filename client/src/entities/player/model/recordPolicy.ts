import type { Resume } from "@mimimilli/shared";
import type { CheckpointReason, PlaybackEvent } from "./playbackMachine";

export type RecordWrite =
  | { type: "lastPlayed"; workId: string }
  | { type: "resume"; workId: string; resume: Resume; reason: CheckpointReason }
  | { type: "completed"; workId: string };

/** 出来事から、server へ書く記録を決める。見るのは出来事の項目1つだけ */
export function recordWrites(event: PlaybackEvent): RecordWrite[] {
  switch (event.type) {
    case "entered":
      return event.track.kind === "work"
        ? [{ type: "lastPlayed", workId: event.track.entry.workId }]
        : [];
    case "checkpoint": {
      const { track } = event;
      if (track.kind !== "work" || track.entry.whole === null) return [];
      return [
        {
          type: "resume",
          workId: track.entry.workId,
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
      const { track } = event;
      return track.kind === "work" && track.entry.whole?.final
        ? [{ type: "completed", workId: track.entry.workId }]
        : [];
    }
    case "trackFailed":
    case "unplayableSkipped":
    case "queueChanged":
      return [];
  }
}

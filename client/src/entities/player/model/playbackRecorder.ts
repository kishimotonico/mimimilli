import type { PlaybackEvent } from "./playbackMachine";
import { recordWrites, type RecordWrite } from "./recordPolicy";

export interface PlaybackRecorderDeps {
  /** 1件を server へ書き、キャッシュへ反映する */
  write: (write: RecordWrite) => Promise<void>;
  /** ページを閉じる間際の書き込み。待てないので、送ることだけをする */
  writeOnPageHide: (write: RecordWrite) => void;
}

export interface PlaybackRecorder {
  record: (event: PlaybackEvent) => void;
  /** それまでに積んだ書き込みがすべて終わると解決する。失敗しても reject しない */
  drain: () => Promise<void>;
}

/** 出来事から決めた記録を、1本の列で順に server へ送る */
export function createPlaybackRecorder(deps: PlaybackRecorderDeps): PlaybackRecorder {
  let tail: Promise<void> = Promise.resolve();
  return {
    record(event) {
      for (const write of recordWrites(event)) {
        if (write.type === "resume" && write.reason === "pagehide") {
          deps.writeOnPageHide(write);
          continue;
        }
        tail = tail.then(() => deps.write(write)).catch(() => {});
      }
    },
    drain: () => tail,
  };
}

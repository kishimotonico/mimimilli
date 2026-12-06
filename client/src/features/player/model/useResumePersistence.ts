import { useCallback, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ResumeBody } from "@mimimilli/shared";
import { saveResumePosition } from "../../../entities/work/api";
import {
  markWorkDetailStaleAfterResumeSave,
  updateCachesAfterResumeSave,
} from "../../../entities/work/model/workCacheUpdates";
import { isResolvedTrack, toTrackRelativeTime } from "../../../entities/player/model/trackTime";
import type { LoadedTrack } from "../../../entities/player/model/loadedTrack";
import type {
  PlayerController,
  ResumeSaveReason,
} from "../../../entities/player/model/playerController";
import type { PlayerRuntimeRefs } from "../../../entities/player/model/playerRuntime";

interface UseResumePersistenceOptions {
  engineRef: PlayerRuntimeRefs["engine"];
  controller: PlayerController;
}

/** 保存のきっかけ。completed は聴了、flush は離脱時などの明示的な保存 */
export type ResumeSaveTrigger = ResumeSaveReason | "completed" | "flush";

/** 5秒ごとの保存で詳細を入れ替えると、再生中に作品ページ全体が描き直される。節目の保存だけ詳細を差し替え、定期の保存は stale にするだけ */
function replacesDetail(trigger: ResumeSaveTrigger): boolean {
  return trigger !== "interval";
}

export function useResumePersistenceController({
  engineRef,
  controller,
}: UseResumePersistenceOptions) {
  const queryClient = useQueryClient();
  const savePromiseRef = useRef<Promise<void> | null>(null);

  const enqueueResumeSave = useCallback(
    (workId: string, resume: ResumeBody, trigger: ResumeSaveTrigger): Promise<void> => {
      // 保存が成功したときだけキャッシュへ書く。失敗はサーバーの値が正なので触らない
      const save = () =>
        saveResumePosition(workId, resume)
          .then(() => {
            if (replacesDetail(trigger)) updateCachesAfterResumeSave(queryClient, workId, resume);
            else markWorkDetailStaleAfterResumeSave(queryClient, workId);
          })
          .catch(() => {});
      const currentSave = savePromiseRef.current;
      const nextSave = currentSave ? currentSave.then(save, save) : save();

      savePromiseRef.current = nextSave;
      void nextSave.then(() => {
        if (savePromiseRef.current === nextSave) {
          savePromiseRef.current = null;
        }
      });
      return nextSave;
    },
    [queryClient],
  );

  const saveCurrentResume = useCallback(
    (
      trigger: ResumeSaveTrigger,
      absolutePosition?: number,
      loadedTrack: LoadedTrack | null = controller.getState().loaded,
    ): Promise<void> => {
      if (!loadedTrack) return Promise.resolve();

      const position = absolutePosition ?? engineRef.current?.getCurrentTime();
      if (position === undefined) return Promise.resolve();

      if (loadedTrack.kind !== "work" || loadedTrack.playlistId === null) {
        return Promise.resolve();
      }
      const trackDuration = isResolvedTrack(loadedTrack.track)
        ? loadedTrack.track.durationSec
        : Number.POSITIVE_INFINITY;
      const offsetSec = toTrackRelativeTime(position, loadedTrack.track, trackDuration);
      return enqueueResumeSave(
        loadedTrack.workId,
        {
          playlistId: loadedTrack.playlistId,
          trackId: loadedTrack.track.id,
          offsetSec,
        },
        trigger,
      );
    },
    [enqueueResumeSave, engineRef, controller],
  );

  return { enqueueResumeSave, saveCurrentResume };
}

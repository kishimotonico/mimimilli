import { useEffect, useRef } from "react";
import type { PlaybackControls } from "../../../entities/player/model/playbackService";
import { useLatest } from "../../../shared/lib/useLatest";
import { useToast } from "../../../shared/ui/useToast";

export function formatSkippedTrackToast(trackTitle: string): string {
  return `「${trackTitle}」を読み込めなかったため飛ばしました`;
}

export function formatUnplayableSkippedToast(count: number): string {
  return `再生できない項目を${count}件飛ばしました`;
}

/** 再生サービスの出来事のうち、知らせるものをトーストにする */
export function usePlaybackToasts(service: PlaybackControls) {
  const failureToast = useLatest(useToast());
  const skippedToast = useLatest(useToast());
  // 飛ばした知らせは1つにまとめ、出ている間に飛ばした件数を足していく
  const skippedCount = useRef(0);

  useEffect(
    () =>
      service.subscribeEvents((event) => {
        if (event.type === "trackFailed" && event.skipped) {
          const entryId = event.track.entry.id;
          failureToast.current.show({
            message: formatSkippedTrackToast(event.track.title),
            variant: "warning",
            actionLabel: "このトラックを再試行",
            onAction: () => service.jumpTo(entryId),
          });
        } else if (event.type === "unplayableSkipped") {
          skippedCount.current += event.entries.length;
          skippedToast.current.show({
            message: formatUnplayableSkippedToast(skippedCount.current),
            variant: "warning",
            onDismiss: () => {
              skippedCount.current = 0;
            },
          });
        }
      }),
    [failureToast, service, skippedToast],
  );
}

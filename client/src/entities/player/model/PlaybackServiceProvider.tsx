import { createContext, useContext, type ReactNode } from "react";
import type { PlaybackControls, PlaybackLifecycle, PlaybackService } from "./playbackService";

const PlaybackServiceContext = createContext<PlaybackService | null>(null);

export function PlaybackServiceProvider({
  service,
  children,
}: {
  service: PlaybackService;
  children: ReactNode;
}) {
  return (
    <PlaybackServiceContext.Provider value={service}>{children}</PlaybackServiceContext.Provider>
  );
}

function usePlaybackServiceContext(): PlaybackService {
  const service = useContext(PlaybackServiceContext);
  if (!service) throw new Error("PlaybackServiceProvider の中で使う");
  return service;
}

/** 画面向けの再生の操作。状態は player の atom から読む */
export function usePlaybackService(): PlaybackControls {
  return usePlaybackServiceContext();
}

/** root の再設定の配線（app 層）だけが使う */
export function usePlaybackLifecycle(): PlaybackLifecycle {
  return usePlaybackServiceContext();
}

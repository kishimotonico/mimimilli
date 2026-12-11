import { createContext, useContext, type ReactNode } from "react";
import type { PlaybackControls } from "./playbackService";

const PlaybackServiceContext = createContext<PlaybackControls | null>(null);

export function PlaybackServiceProvider({
  service,
  children,
}: {
  service: PlaybackControls;
  children: ReactNode;
}) {
  return (
    <PlaybackServiceContext.Provider value={service}>{children}</PlaybackServiceContext.Provider>
  );
}

/** 画面向けの再生の操作。状態は player の atom から読む */
export function usePlaybackService(): PlaybackControls {
  const service = useContext(PlaybackServiceContext);
  if (!service) throw new Error("usePlaybackService must be used within PlaybackServiceProvider");
  return service;
}

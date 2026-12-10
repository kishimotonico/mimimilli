import { createContext, useContext, type ReactNode } from "react";
import type { PlaybackService } from "./playbackService";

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

/** 再生サービス。画面はこのメソッドを呼び、状態は player の atom から読む */
export function usePlaybackService(): PlaybackService {
  const service = useContext(PlaybackServiceContext);
  if (!service) throw new Error("usePlaybackService must be used within PlaybackServiceProvider");
  return service;
}

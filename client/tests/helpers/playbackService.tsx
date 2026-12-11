import { useState, type ReactNode } from "react";
import { vi } from "vitest";
import type { Work } from "@mimimilli/shared";
import type {
  AudioEngine,
  AudioEngineCallbacks,
} from "../../src/entities/player/model/audioEngine";
import { DEFAULT_PLAYBACK_SETTINGS } from "../../src/entities/player/model/playbackSettings";
import { PlaybackServiceProvider } from "../../src/entities/player/model/PlaybackServiceProvider";
import {
  createPlaybackService,
  type PlaybackService,
  type PlaybackServiceDeps,
} from "../../src/entities/player/model/playbackService";

export interface FakeEngine extends AudioEngine {
  callbacks: AudioEngineCallbacks;
  currentTime: number;
  loads: { url: string; pendingSeekSec?: number; autoplay: boolean }[];
}

/** 呼ばれた操作を控えるだけの engine。callbacks から engine の出来事を流せる */
export function createFakeEngine(callbacks: AudioEngineCallbacks): FakeEngine {
  const engine: FakeEngine = {
    callbacks,
    currentTime: 0,
    loads: [],
    load: vi.fn((url: string, opts: { pendingSeekSec?: number; autoplay: boolean }) => {
      engine.loads.push({ url, pendingSeekSec: opts.pendingSeekSec, autoplay: opts.autoplay });
      engine.currentTime = opts.pendingSeekSec ?? 0;
      return () => {};
    }),
    play: vi.fn(),
    pause: vi.fn(),
    seek: vi.fn((time: number) => {
      engine.currentTime = time;
    }),
    setVolume: vi.fn(),
    setPlaybackRate: vi.fn(),
    setChannelSwap: vi.fn(),
    getCurrentTime: () => engine.currentTime,
    getDuration: () => 0,
    destroy: vi.fn(),
  };
  return engine;
}

export interface TestPlayback {
  service: PlaybackService;
  /** 最初の読み込みで作られる */
  engine: () => FakeEngine;
  prepareWork: ReturnType<typeof vi.fn<(workId: string) => Promise<Work>>>;
  loadWorkDetail: ReturnType<typeof vi.fn<(workId: string) => Promise<Work>>>;
}

export function createTestPlaybackService(
  overrides: Partial<PlaybackServiceDeps> = {},
): TestPlayback {
  let engine: FakeEngine | null = null;
  let count = 0;
  const prepareWork = vi.fn<(workId: string) => Promise<Work>>(() =>
    Promise.reject(new Error("prepareWork is not stubbed")),
  );
  const loadWorkDetail = vi.fn<(workId: string) => Promise<Work>>(() =>
    Promise.reject(new Error("loadWorkDetail is not stubbed")),
  );
  const service = createPlaybackService({
    createEngine: (callbacks) => {
      engine = createFakeEngine(callbacks);
      return engine;
    },
    audioUrlOf: (track) => (track.kind === "work" ? `work:${track.media.file}` : track.entry.path),
    prepareWork,
    loadWorkDetail,
    classifyPrepareError: (error) => ({
      reason: "network",
      message: error instanceof Error ? error.message : "failed",
    }),
    newId: () => `e${(count += 1)}`,
    settings: DEFAULT_PLAYBACK_SETTINGS,
    tickIntervalMs: 5000,
    ...overrides,
  });
  return {
    service,
    engine: () => {
      if (!engine) throw new Error("engine is not created yet");
      return engine;
    },
    prepareWork,
    loadWorkDetail,
  };
}

/** 準備の API を works で答えるようにし、1つ目の作品をまるごと頭から鳴らして engine を読み込み済みにする */
export async function startPlayback(playback: TestPlayback, works: readonly Work[]) {
  playback.prepareWork.mockImplementation((workId) => {
    const work = works.find((candidate) => candidate.id === workId);
    return work ? Promise.resolve(work) : Promise.reject(new Error(`unknown ${workId}`));
  });
  await playback.service.playWork(works[0]!, { kind: "head" });
  playback.engine().callbacks.onReady();
  playback.engine().callbacks.onPlay();
}

/** 作品の詳細を work で答えるようにして、作品まるごとをキューへ入れる */
export async function enqueueWork(
  playback: TestPlayback,
  work: Work,
  at: "next" | "end" = "end",
): Promise<void> {
  playback.loadWorkDetail.mockResolvedValue(work);
  await playback.service.enqueueWorks([work], at);
}

export function TestPlaybackProvider({
  service,
  children,
}: {
  service?: PlaybackService;
  children?: ReactNode;
}) {
  const [fallback] = useState(() => createTestPlaybackService().service);
  return (
    <PlaybackServiceProvider service={service ?? fallback}>{children}</PlaybackServiceProvider>
  );
}

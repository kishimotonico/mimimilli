import { useState, type ReactNode } from "react";
import { vi } from "vitest";
import { toWorkExpansion, type Work, type WorkExpansion } from "@mimimilli/shared";
import type { InsertAt } from "../../src/entities/player/model/playbackIO";
import { loadedOf } from "../../src/entities/player/model/playbackState";
import type { QueueStart } from "../../src/entities/player/model/queue";
import type { QueueRequest } from "../../src/entities/player/model/queueRequest";
import type {
  AudioEngine,
  AudioEngineCallbacks,
} from "../../src/entities/player/model/audioEngine";
import { DEFAULT_PLAYBACK_SETTINGS } from "../../src/entities/player/model/playbackSettings";
import { PlaybackServiceProvider } from "../../src/entities/player/model/PlaybackServiceProvider";
import {
  createPlaybackService,
  type PlaybackControls,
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

type ExpandWorks = PlaybackServiceDeps["expandWorks"];

export interface TestPlayback {
  service: PlaybackService;
  /** 最初の読み込みで作られる */
  engine: () => FakeEngine;
  /** 既定では serve した作品で答え、無ければ reject する */
  prepareWork: ReturnType<typeof vi.fn<(workId: string) => Promise<Work>>>;
  /** 既定では serve した作品を展開し、無ければ見つからないと答える */
  expandWorks: ReturnType<typeof vi.fn<ExpandWorks>>;
  /** 展開と準備の API が答える作品を足す */
  serve: (works: readonly Work[]) => void;
}

export function expansionsFrom(
  library: ReadonlyMap<string, Work>,
  works: Parameters<ExpandWorks>[0],
): WorkExpansion[] {
  return works.map(({ workId, variant }) => {
    const work = library.get(workId);
    return work ? toWorkExpansion(work, variant) : { workId, found: false };
  });
}

export function createTestPlaybackService(
  overrides: Partial<PlaybackServiceDeps> = {},
): TestPlayback {
  let engine: FakeEngine | null = null;
  let count = 0;
  const library = new Map<string, Work>();
  const prepareWork = vi.fn<(workId: string) => Promise<Work>>((workId) => {
    const work = library.get(workId);
    return work ? Promise.resolve(work) : Promise.reject(new Error(`unknown ${workId}`));
  });
  const expandWorks = vi.fn<ExpandWorks>((works) =>
    Promise.resolve(expansionsFrom(library, works)),
  );
  const service = createPlaybackService({
    createEngine: (callbacks) => {
      engine = createFakeEngine(callbacks);
      return engine;
    },
    audioUrlOf: (track) => (track.kind === "work" ? `work:${track.media.file}` : track.entry.path),
    prepareWork,
    expandWorks,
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
    expandWorks,
    serve(works) {
      for (const work of works) library.set(work.id, work);
    },
  };
}

/** engine にトラックが載るまで待つ（準備の結果は非同期に届く） */
export function untilLoaded(service: PlaybackService): Promise<void> {
  return new Promise((resolve) => {
    if (loadedOf(service.getState().phase)) return resolve();
    const unsubscribe = service.subscribe((state) => {
      if (!loadedOf(state.phase)) return;
      unsubscribe();
      resolve();
    });
  });
}

export function replaceRequest(workId: string, start: QueueStart = { kind: "head" }) {
  return {
    items: { kind: "works", works: [{ workId }] },
    place: { kind: "replace", start },
  } satisfies QueueRequest;
}

export function insertRequest(workIds: readonly string[], at: InsertAt = "end") {
  return {
    items: { kind: "works", works: workIds.map((workId) => ({ workId })) },
    place: { kind: "insert", at },
  } satisfies QueueRequest;
}

/** works を serve し、1つ目の作品をまるごと頭から鳴らして engine を読み込み済みにする */
export async function startPlayback(playback: TestPlayback, works: readonly Work[]) {
  playback.serve(works);
  await playback.service.enqueue(replaceRequest(works[0]!.id));
  await untilLoaded(playback.service);
  playback.engine().callbacks.onReady();
  playback.engine().callbacks.onPlay();
}

/** work を serve し、作品まるごとをキューへ入れる */
export async function enqueueWork(
  playback: TestPlayback,
  work: Work,
  at: InsertAt = "end",
): Promise<void> {
  playback.serve([work]);
  await playback.service.enqueue(insertRequest([work.id], at));
}

export function TestPlaybackProvider({
  service,
  children,
}: {
  service?: PlaybackControls;
  children?: ReactNode;
}) {
  const [fallback] = useState(() => createTestPlaybackService().service);
  return (
    <PlaybackServiceProvider service={service ?? fallback}>{children}</PlaybackServiceProvider>
  );
}

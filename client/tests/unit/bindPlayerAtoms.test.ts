import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import type { Work } from "@mimimilli/shared";
import { bindPlayerAtoms } from "../../src/app/model/bindPlayerAtoms";
import { playerCoreAtom, playerCurrentTimeAtom } from "../../src/entities/player/model/atoms";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { createTestPlaybackService, startPlayback } from "../helpers/playbackService";
import { queueWork, trackId } from "../helpers/playQueueFixtures";
import { createTestQueryClient } from "../helpers/render";

describe("bindPlayerAtoms", () => {
  it("サービスの状態と詳細キャッシュの作品を表示の atom へ写し、キャッシュが消えても作品を残す", async () => {
    const work = queueWork(1, 2);
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(WORK_QUERY_KEYS.detail(work.id), work);
    const store = createStore();
    const playback = createTestPlaybackService();
    bindPlayerAtoms(playback.service, store, queryClient);

    await startPlayback(playback, [work]);
    playback.engine().callbacks.onTimeUpdate(3);

    expect(store.get(playerCoreAtom)).toMatchObject({
      isPlaying: true,
      currentWork: work,
      currentTrack: { workId: work.id, trackId: trackId(1, 0) },
    });
    expect(store.get(playerCurrentTimeAtom)).toBe(3);

    const renamed: Work = { ...work, title: "改名した作品" };
    queryClient.setQueryData(WORK_QUERY_KEYS.detail(work.id), renamed);
    expect(store.get(playerCoreAtom).currentWork?.title).toBe("改名した作品");

    queryClient.removeQueries({ queryKey: WORK_QUERY_KEYS.detail(work.id) });
    playback.service.next();
    expect(store.get(playerCoreAtom).currentTrack?.trackId).toBe(trackId(1, 1));
    expect(store.get(playerCoreAtom).currentWork?.title).toBe("改名した作品");
  });
});

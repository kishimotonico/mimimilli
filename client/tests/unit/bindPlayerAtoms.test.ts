import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import { bindPlayerAtoms } from "../../src/app/model/bindPlayerAtoms";
import {
  playerCoreAtom,
  playerCurrentTimeAtom,
  playerQueueAtom,
} from "../../src/entities/player/model/atoms";
import { createTestPlaybackService, startPlayback } from "../helpers/playbackService";
import { queueWork, trackId } from "../helpers/playQueueFixtures";

describe("bindPlayerAtoms", () => {
  it("サービスの状態を表示の atom へ写し、項目の移動に前後と次の作品が付いてくる", async () => {
    const work = queueWork(1, 2);
    const store = createStore();
    const playback = createTestPlaybackService();
    bindPlayerAtoms(playback.service, store);

    await startPlayback(playback, [work]);
    playback.engine().callbacks.onTimeUpdate(3);

    expect(store.get(playerCoreAtom)).toMatchObject({
      isPlaying: true,
      currentTrack: {
        workId: work.id,
        trackId: trackId(1, 0),
        canNext: true,
      },
      nextWorkId: work.id,
    });
    expect(store.get(playerCurrentTimeAtom)).toBe(3);
    const queue = store.get(playerQueueAtom);
    expect(queue.entries).toHaveLength(2);
    playback.engine().callbacks.onTimeUpdate(4);
    expect(store.get(playerQueueAtom)).toBe(queue);

    playback.service.next();
    expect(store.get(playerQueueAtom).cursorId).toBe(queue.entries[1]!.id);
    expect(store.get(playerCoreAtom).currentTrack).toMatchObject({
      trackId: trackId(1, 1),
      canNext: false,
    });
    expect(store.get(playerCoreAtom).nextWorkId).toBeNull();
  });
});

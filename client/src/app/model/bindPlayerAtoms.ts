import type { createStore } from "jotai";
import {
  playerCoreAtom,
  playerCurrentTimeAtom,
  playerDurationAtom,
  playerQueueAtom,
} from "../../entities/player/model/atoms";
import { pruneHeadingKeys } from "../../entities/player/model/queue";
import { queueCollapsedAtom } from "../../features/player/model/queuePanel";
import { createPlayerQueueProjection } from "../../entities/player/model/playerQueueProjection";
import { durationOf } from "../../entities/player/model/playbackState";
import { projectPlayerCore } from "../../entities/player/model/playerCoreProjection";
import type { PlaybackService } from "../../entities/player/model/playbackService";

type JotaiStore = ReturnType<typeof createStore>;

/** 再生サービスの状態と設定を player の表示 atom へ写す。写すのはここだけ。戻り値で止める */
export function bindPlayerAtoms(service: PlaybackService, store: JotaiStore): () => void {
  const projectPlayerQueue = createPlayerQueueProjection();
  const apply = () => {
    const state = service.getState();
    const previous = store.get(playerCoreAtom);
    const next = projectPlayerCore(state, service.getSettings(), previous);
    if (next !== previous) store.set(playerCoreAtom, next);
    const previousQueue = store.get(playerQueueAtom);
    const nextQueue = projectPlayerQueue(state, previousQueue);
    if (nextQueue !== previousQueue) {
      store.set(playerQueueAtom, nextQueue);
      store.set(queueCollapsedAtom, (keys) => pruneHeadingKeys(keys, nextQueue.entries));
    }
    store.set(playerCurrentTimeAtom, state.positionSec);
    store.set(playerDurationAtom, durationOf(state));
  };

  apply();
  const unsubscribeState = service.subscribe(apply);
  const unsubscribeSettings = service.subscribeSettings(apply);
  return () => {
    unsubscribeState();
    unsubscribeSettings();
  };
}

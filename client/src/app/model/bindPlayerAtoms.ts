import type { createStore } from "jotai";
import {
  playerCoreAtom,
  playerCurrentTimeAtom,
  playerDurationAtom,
} from "../../entities/player/model/atoms";
import { durationOf } from "../../entities/player/model/playbackMachine";
import { projectPlayerCore } from "../../entities/player/model/playerCoreProjection";
import type { PlaybackService } from "../../entities/player/model/playbackService";

type JotaiStore = ReturnType<typeof createStore>;

/** 再生サービスの状態を player の表示 atom へ写す。写すのはここだけ。戻り値で止める */
export function bindPlayerAtoms(service: PlaybackService, store: JotaiStore): () => void {
  const apply = () => {
    const state = service.getState();
    const previous = store.get(playerCoreAtom);
    const next = projectPlayerCore(state, previous);
    if (next !== previous) store.set(playerCoreAtom, next);
    store.set(playerCurrentTimeAtom, state.positionSec);
    store.set(playerDurationAtom, durationOf(state));
  };

  apply();
  return service.subscribe(apply);
}

import type { QueryClient } from "@tanstack/react-query";
import type { createStore } from "jotai";
import type { Work } from "@mimimilli/shared";
import { WORK_QUERY_KEYS } from "../../entities/work/queryKeys";
import {
  playerCoreAtom,
  playerCurrentTimeAtom,
  playerDurationAtom,
} from "../../entities/player/model/atoms";
import { durationOf } from "../../entities/player/model/playbackMachine";
import { projectPlayerCore } from "../../entities/player/model/playerCoreProjection";
import type { PlaybackService } from "../../entities/player/model/playbackService";

type JotaiStore = ReturnType<typeof createStore>;

function isWorkDetailKey(queryKey: readonly unknown[], workId: string): boolean {
  const [root, id] = queryKey;
  return queryKey.length === 2 && root === WORK_QUERY_KEYS.allDetails()[0] && id === workId;
}

/** 再生サービスの状態を player の表示 atom へ写す。写すのはここだけ。戻り値で止める */
export function bindPlayerAtoms(
  service: PlaybackService,
  store: JotaiStore,
  queryClient: QueryClient,
): () => void {
  // 詳細キャッシュが捨てられても表示が消えないよう、最後に見た作品を控える
  let lastWork: Work | null = null;
  const workOf = (workId: string): Work | null => {
    const cached = queryClient.getQueryData<Work>(WORK_QUERY_KEYS.detail(workId));
    if (cached) lastWork = cached;
    return cached ?? (lastWork?.id === workId ? lastWork : null);
  };

  const apply = () => {
    const state = service.getState();
    const previous = store.get(playerCoreAtom);
    const next = projectPlayerCore(state, workOf, previous);
    if (next !== previous) store.set(playerCoreAtom, next);
    store.set(playerCurrentTimeAtom, state.positionSec);
    store.set(playerDurationAtom, durationOf(state));
  };

  apply();
  const unsubscribeService = service.subscribe(apply);
  const unsubscribeCache = queryClient.getQueryCache().subscribe((event) => {
    const workId = store.get(playerCoreAtom).currentTrack?.workId;
    if (event.type === "updated" && workId && isWorkDetailKey(event.query.queryKey, workId)) {
      apply();
    }
  });
  return () => {
    unsubscribeService();
    unsubscribeCache();
  };
}

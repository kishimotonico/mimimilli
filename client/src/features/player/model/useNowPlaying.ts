import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { playerCoreAtom } from "../../../entities/player/model/atoms";
import { selectNowPlaying, type NowPlaying } from "../../../entities/player/model/nowPlaying";
import { workDetailQueryOptions } from "../../../entities/work/workDetailQueryOptions";

/** 再生のために読むだけの詳細。キャッシュに無いときだけ取りに行き、取り直しでは動かさない */
function playerWorkQuery(workId: string | null) {
  return {
    ...workDetailQueryOptions(workId),
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  } as const;
}

/** いま再生中。作品の詳細は詳細キャッシュから読み、無ければ項目の控えを使う */
export function useNowPlaying(): NowPlaying | null {
  const playing = useAtomValue(playerCoreAtom).currentTrack;
  const { data } = useQuery(playerWorkQuery(playing?.workId ?? null));
  return selectNowPlaying(playing, data);
}

/** 次の項目の作品を先に詳細キャッシュへ入れる。キューの全作品は取らない */
export function useWarmNextWork(): void {
  const nextWorkId = useAtomValue(playerCoreAtom).nextWorkId;
  useQuery(playerWorkQuery(nextWorkId));
}

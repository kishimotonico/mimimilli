import { useEffect } from "react";
import { useLatest } from "../../../../shared/lib/useLatest";

/** 閉じるときに呼ばれる関数を ChipEditor へ登録する。commit は最新のものが呼ばれる */
export function useFlush(onFlush: (flush: (() => void) | null) => void, commit: () => void) {
  const latest = useLatest(commit);
  useEffect(() => {
    onFlush(() => latest.current());
    return () => onFlush(null);
  }, [onFlush, latest]);
}

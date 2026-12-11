// 送信中の編集を数え、すべて終わった時点で1回だけ取り直す。成功でも失敗でも取り直す。
// 途中の取り直しが、別の送信中の編集の楽観の状態を消さないようにする。

export interface RefreshGate {
  /** task を送信中として数え、数が 0 に戻ったら refresh を待ってから返る */
  run: <T>(task: () => Promise<T>) => Promise<T>;
}

export function createRefreshGate(refresh: () => Promise<void>): RefreshGate {
  let pending = 0;
  return {
    run: async (task) => {
      pending += 1;
      try {
        return await task();
      } finally {
        pending -= 1;
        if (pending === 0) await refresh();
      }
    },
  };
}

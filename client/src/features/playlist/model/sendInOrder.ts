// 同じプレイリストの項目の編集の送信を、呼んだ順に1つずつ流す。
// 待ち行列はモジュールで共有し、画面を開き直しても先の操作を追い越さない。

const tails = new Map<string, Promise<unknown>>();

/** playlistId ごとに、先に呼ばれた task が終わってから task を始める。失敗は呼び出し元へ返し、後ろは止めない */
export function sendInOrder<T>(playlistId: string, task: () => Promise<T>): Promise<T> {
  const previous = tails.get(playlistId) ?? Promise.resolve();
  const run = previous.then(task);
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  tails.set(playlistId, tail);
  void tail.then(() => {
    if (tails.get(playlistId) === tail) tails.delete(playlistId);
  });
  return run;
}

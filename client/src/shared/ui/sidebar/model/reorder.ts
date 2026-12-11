/** 古い一覧で全件の並べ替えを送り、サーバーが ID の過不足で断ったとき（400）のトースト */
export const REORDER_STALE_MESSAGE = "並べ替えられませんでした。最新の並びに戻しました";

export type ReorderOperation = "reorder-before" | "reorder-after";

/** source を target の前後へ動かした ID 列。動かせないときは null */
export function reorderIds(
  ids: readonly string[],
  sourceId: string,
  targetId: string,
  operation: ReorderOperation,
): string[] | null {
  if (sourceId === targetId || !ids.includes(sourceId) || !ids.includes(targetId)) return null;
  const rest = ids.filter((id) => id !== sourceId);
  const targetIndex = rest.indexOf(targetId);
  const next = [...rest];
  next.splice(operation === "reorder-before" ? targetIndex : targetIndex + 1, 0, sourceId);
  return next.every((id, index) => id === ids[index]) ? null : next;
}

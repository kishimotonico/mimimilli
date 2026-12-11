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

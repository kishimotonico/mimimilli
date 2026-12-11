/** 作品IDを一覧の表示順（rank は一覧全体のID列）に並べる。一覧に無い作品は後ろへ、渡された順のまま */
export function inListOrder(ids: readonly string[], rank: readonly string[]): string[] {
  const wanted = new Set(ids);
  const ordered = rank.filter((id) => wanted.has(id));
  const placed = new Set(ordered);
  return [...ordered, ...ids.filter((id) => !placed.has(id))];
}

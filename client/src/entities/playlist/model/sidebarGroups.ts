import type { Playlist } from "@mimimilli/shared";

export interface PlaylistGroups {
  /** ピン留めしたもの。サイドバーの順 */
  pinned: Playlist[];
  /** していないもの（非表示を除く） */
  others: Playlist[];
  hidden: Playlist[];
}

/** サイドバーの塊。並びは position 1本で、ピン留め・非表示は塊への分け方だけを決める（ADR-0053） */
export function groupPlaylists(playlists: readonly Playlist[]): PlaylistGroups {
  const sorted = [...playlists].sort((a, b) => a.position - b.position);
  return {
    pinned: sorted.filter((playlist) => playlist.pinned),
    others: sorted.filter((playlist) => !playlist.pinned && !playlist.hidden),
    hidden: sorted.filter((playlist) => playlist.hidden),
  };
}

/** 塊の中の新しい順を、その塊が占めていた position の枠へ当てはめる。ほかの行の枠は動かさない */
export function placeInSlots(
  allIds: readonly string[],
  groupIds: readonly string[],
  nextGroupIds: readonly string[],
): string[] {
  const inGroup = new Set(groupIds);
  const next = [...nextGroupIds];
  return allIds.map((id) => (inGroup.has(id) ? next.shift()! : id));
}

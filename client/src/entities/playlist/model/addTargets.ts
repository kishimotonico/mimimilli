import { japaneseSortKey, type Playlist } from "@mimimilli/shared";

export interface AddTargets {
  /** ピン留めしたもの。サイドバーの順 */
  pinned: Playlist[];
  /** していないもの。最近足した順（足したことが無ければ作った日時）、同じなら position の順 */
  others: Playlist[];
}

/** 絞り込みの欄を出す件数（これ以上のとき） */
export const ADD_TARGETS_FILTER_MIN = 11;

const recency = (playlist: Playlist) => playlist.lastAddedAt ?? playlist.createdAt;

/** 「プレイリストに追加」の子のメニューの候補。非表示のものは出さない（ADR-0053） */
export function addTargets(playlists: readonly Playlist[]): AddTargets {
  const shown = playlists.filter((playlist) => !playlist.hidden);
  return {
    pinned: shown.filter((p) => p.pinned).sort((a, b) => a.position - b.position),
    others: shown
      .filter((p) => !p.pinned)
      .sort((a, b) => {
        const at = recency(a);
        const bt = recency(b);
        return at === bt ? a.position - b.position : at < bt ? 1 : -1;
      }),
  };
}

export function addTargetCount(targets: AddTargets): number {
  return targets.pinned.length + targets.others.length;
}

/** 名前を japaneseSortKey で畳んだ部分一致で絞る。ピン留めの塊とそうでない塊は保つ */
export function filterAddTargets(targets: AddTargets, query: string): AddTargets {
  const key = japaneseSortKey(query.trim());
  if (key === "") return targets;
  const match = (playlist: Playlist) => japaneseSortKey(playlist.name).includes(key);
  return { pinned: targets.pinned.filter(match), others: targets.others.filter(match) };
}

// 作品一覧のグリッドの表示設定。URLには含めず、ブラウザーを再起動しても直前の見た目を復元する。
// 作品のグリッドを出すどの一覧でもタイルの大きさと敷き詰め形式を共有する。

import { atomWithStorage } from "jotai/utils";

/** グリッドの敷き詰め形式。square=1:1タイル / justified=原寸ジャスティファイド */
export type GridLayoutMode = "square" | "justified";

export const workTileSizeAtom = atomWithStorage<number>("mimimilli:libraryTileSize", 176);
export const workGridLayoutModeAtom = atomWithStorage<GridLayoutMode>(
  "mimimilli:libraryGridLayoutMode",
  "square",
);

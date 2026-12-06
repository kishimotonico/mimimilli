// 作品一覧のグリッドの表示設定。URLには含めず、ブラウザーを再起動しても直前の見た目を復元する。
// 作品のグリッドを出すどの一覧でもタイルの大きさと敷き詰め形式を共有する。

import { atomWithStorage } from "jotai/utils";
import type { GridLayoutMode } from "../../../entities/library/types";

export const workTileSizeAtom = atomWithStorage<number>("mimimilli:libraryTileSize", 176);
// グリッドの敷き詰め形式。square=1:1タイル / justified=原寸ジャスティファイド
export const workGridLayoutModeAtom = atomWithStorage<GridLayoutMode>(
  "mimimilli:libraryGridLayoutMode",
  "square",
);

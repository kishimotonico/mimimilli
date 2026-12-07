// 最後に使ったソート（作品一覧で効いていた固定でないソート）。起動直後・URL を直接開いたときの引き継ぎの初期値。
// DB には置かず、この端末のブラウザだけに持つ。
import { INITIAL_SORT, sortIdSchema, type SortId } from "@mimimilli/shared";

export const LAST_SORT_STORAGE_KEY = "mimimilli.library.lastSort";

/** 壊れた値・無い値・ストレージが使えないときは INITIAL_SORT */
export function readLastSort(storage: Pick<Storage, "getItem"> = localStorage): SortId {
  try {
    const parsed = sortIdSchema.safeParse(storage.getItem(LAST_SORT_STORAGE_KEY));
    return parsed.success ? parsed.data : INITIAL_SORT;
  } catch {
    return INITIAL_SORT;
  }
}

export function writeLastSort(sort: SortId, storage: Pick<Storage, "setItem"> = localStorage) {
  try {
    storage.setItem(LAST_SORT_STORAGE_KEY, sort);
  } catch {
    // 保存できなくても、画面の動作は変えない
  }
}

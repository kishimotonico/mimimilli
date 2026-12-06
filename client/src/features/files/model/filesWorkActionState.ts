// 登録・解除・取り込みの状態を、プレビューの作り直しをまたいでパス単位で持つ。

import { atom } from "jotai";
import type { WorkSourceMutationResult } from "@mimimilli/shared";
import { projectionNoticeMessage } from "../../../entities/work/sourceMutation";

export const REGISTER_PREVIEW_MUTATION_KEY = ["files", "register-preview"] as const;

/** 一覧への反映が済んでいない作品ファイルの変更。パス → 結果 */
export const pendingProjectionsAtom = atom<ReadonlyMap<string, WorkSourceMutationResult>>(
  new Map(),
);

export const setPendingProjectionAtom = atom(
  null,
  (get, set, update: { path: string; result: WorkSourceMutationResult }) => {
    const next = new Map(get(pendingProjectionsAtom));
    if (projectionNoticeMessage(update.result.projection)) next.set(update.path, update.result);
    else next.delete(update.path);
    set(pendingProjectionsAtom, next);
  },
);

export const clearPendingProjectionAtom = atom(null, (get, set, path: string) => {
  const next = new Map(get(pendingProjectionsAtom));
  if (next.delete(path)) set(pendingProjectionsAtom, next);
});

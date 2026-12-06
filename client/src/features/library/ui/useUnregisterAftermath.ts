import { useCallback } from "react";
import { flushSync } from "react-dom";
import { useSetAtom } from "jotai";
import { useQueryClient } from "@tanstack/react-query";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";
import { deselectUnregisteredWorkAtom } from "../../../entities/library/model/navigationActions";
import { neighborInCachedWorks } from "../../../entities/library/model/neighborInCachedWorks";
import {
  focusListAfterFailedRemoval,
  focusListAfterRemoval,
} from "../../../widgets/work-list/ui/focusListEntry";

/**
 * 登録解除した作品の後始末（単体・一括で共通）。繰り上がる隣の作品を確定時に決め、返した関数を成功の直後に呼ぶと、
 * 選択を外して一覧を描き直し（404 起点の選択解除 useLibrarySelectionCleanup は非同期に後から走る）、
 * 隣の行（解除できなかった作品があればその先頭）へフォーカスを移す。getRemovedRoot は、消える詳細など、フォーカスが中にあれば移す要素
 */
export function useUnregisterAftermath(view: ResolvedLibraryView | null, searchQuery: string) {
  const queryClient = useQueryClient();
  const deselectUnregisteredWork = useSetAtom(deselectUnregisteredWorkAtom);
  return useCallback(
    (workIds: readonly string[], getRemovedRoot: () => Element | null = () => null) => {
      const neighborId = neighborInCachedWorks(queryClient, view, searchQuery, workIds);
      return (removedIds: readonly string[] = workIds, failedIds: readonly string[] = []) => {
        // 描き直すと詳細は外れるので、フォーカスが中にあったかは描き直す前に求める
        const active = document.activeElement;
        const root = getRemovedRoot();
        // キャッシュから消えた作品の行は、一覧の描き直しが遅れてまだ DOM に残っていることがある。
        // その行にフォーカスがあるときも、行が外れてから失われるフォーカスとして移す
        const activeWorkId = active?.closest("[data-work-id]")?.getAttribute("data-work-id");
        const wasInRemovedRoot =
          active !== null &&
          (!!root?.contains(active) || (!!activeWorkId && removedIds.includes(activeWorkId)));
        flushSync(() => {
          for (const id of removedIds) deselectUnregisteredWork(id);
        });
        const firstFailed = failedIds[0];
        if (firstFailed === undefined) focusListAfterRemoval(neighborId, wasInRemovedRoot);
        else focusListAfterFailedRemoval(firstFailed, wasInRemovedRoot);
      };
    },
    [queryClient, view, searchQuery, deselectUnregisteredWork],
  );
}

// 作品の一括操作（お気に入り・タグ・登録解除）と、そのトースト。右クリックメニューとサイドバーへのドロップが
// 同じ口を使い、トーストの発行元をライブラリ画面で1つにして互いに置き換える（ADR-0045）。

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { useAtomValue } from "jotai";
import { appModeAtom } from "../../../entities/navigation/model/appRouteStore";
import {
  useBulkAddWorkTagMutation,
  useBulkBookmarkWorksMutation,
  useBulkRemoveWorkTagMutation,
  useBulkUnregisterWorksMutation,
} from "../../../entities/work/model/workMutations";
import { apiErrorMessage } from "../../../shared/lib/apiError";
import { useToast } from "../../../shared/ui/useToast";

export interface LibraryBulkActions {
  /** お気に入りにする・外す。値が変わった作品があれば「元に戻す」付きのトーストを出す */
  setBookmark: (ids: readonly string[], bookmarked: boolean) => Promise<void>;
  /** タグを付ける。値が変わった作品があれば「元に戻す」付きのトーストを出す */
  addTag: (ids: readonly string[], tag: string) => Promise<void>;
  /** 登録解除する。失敗した作品のIDを返す（全件失敗の例外も含む）。元に戻せない */
  unregister: (ids: readonly string[]) => Promise<{ failedIds: readonly string[] }>;
}

const LibraryBulkActionsContext = createContext<LibraryBulkActions | null>(null);

export function useLibraryBulkActions(): LibraryBulkActions {
  const actions = useContext(LibraryBulkActionsContext);
  if (!actions) throw new Error("LibraryBulkActionsProvider の中で使う");
  return actions;
}

function countLabel(count: number, single: string, multiple: (n: number) => string): string {
  return count === 1 ? single : multiple(count);
}

export function LibraryBulkActionsProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const inLibrary = useAtomValue(appModeAtom) === "library";
  // ライブラリを離れるたびに進める。操作を始めたときの番号から変わっていたら、成功のトーストを出さない
  const generationRef = useRef(0);
  const bookmark = useBulkBookmarkWorksMutation();
  const addTagMutation = useBulkAddWorkTagMutation();
  const removeTagMutation = useBulkRemoveWorkTagMutation();
  const unregisterMutation = useBulkUnregisterWorksMutation();

  useEffect(() => {
    if (inLibrary) return;
    generationRef.current += 1;
    toast.dismiss();
  }, [inLibrary, toast]);

  const reportUndo = useCallback(
    (undo: Promise<{ failedIds: readonly string[] }>) => {
      undo.then(
        ({ failedIds }) => {
          if (failedIds.length > 0) toast.error(`${failedIds.length}件は元に戻せませんでした`);
        },
        (cause: unknown) => toast.error(apiErrorMessage(cause, "元に戻せませんでした")),
      );
    },
    [toast],
  );

  const setBookmark = useCallback<LibraryBulkActions["setBookmark"]>(
    async (ids, bookmarked) => {
      const generation = generationRef.current;
      let result;
      try {
        result = await bookmark.mutateAsync({ workIds: ids, bookmarked });
      } catch (cause) {
        toast.error(apiErrorMessage(cause, "お気に入りを変更できませんでした"));
        return;
      }
      if (generation !== generationRef.current) {
        if (result.failedIds.length > 0) toast.error(failedMessage(result.failedIds.length));
        return;
      }
      const changed = result.changedIds.length;
      if (changed === 0) {
        if (hasUnchanged(ids, result)) {
          toast.show({
            message: bookmarked ? "すでにお気に入りです" : "お気に入りに入っていません",
            variant: "success",
          });
        }
      } else {
        let undone = false;
        toast.show({
          message: bookmarked
            ? countLabel(
                changed,
                "お気に入りに追加しました",
                (n) => `${n}件をお気に入りに追加しました`,
              )
            : countLabel(
                changed,
                "お気に入りから外しました",
                (n) => `${n}件をお気に入りから外しました`,
              ),
          variant: "success",
          actionLabel: "元に戻す",
          onAction: () => {
            if (undone) return;
            undone = true;
            reportUndo(
              bookmark.mutateAsync({ workIds: result.changedIds, bookmarked: !bookmarked }),
            );
          },
          dismissOnUnmount: false,
        });
      }
      if (result.failedIds.length > 0) toast.error(failedMessage(result.failedIds.length));
    },
    [bookmark, toast, reportUndo],
  );

  const addTag = useCallback<LibraryBulkActions["addTag"]>(
    async (ids, tag) => {
      const generation = generationRef.current;
      let result;
      try {
        result = await addTagMutation.mutateAsync({ workIds: ids, tag });
      } catch (cause) {
        toast.error(apiErrorMessage(cause, "タグを付けられませんでした"));
        return;
      }
      if (generation !== generationRef.current) {
        if (result.failedIds.length > 0) toast.error(failedMessage(result.failedIds.length));
        return;
      }
      const changed = result.changedIds.length;
      if (changed === 0) {
        if (hasUnchanged(ids, result)) {
          toast.show({ message: `すでに「${tag}」が付いています`, variant: "success" });
        }
      } else {
        let undone = false;
        toast.show({
          message: countLabel(
            changed,
            `「${tag}」を付けました`,
            (n) => `${n}件に「${tag}」を付けました`,
          ),
          variant: "success",
          actionLabel: "元に戻す",
          onAction: () => {
            if (undone) return;
            undone = true;
            reportUndo(removeTagMutation.mutateAsync({ workIds: result.changedIds, tag }));
          },
          dismissOnUnmount: false,
        });
      }
      if (result.failedIds.length > 0) {
        toast.error(`${result.failedIds.length}件は付けられませんでした`);
      }
    },
    [addTagMutation, removeTagMutation, toast, reportUndo],
  );

  const unregister = useCallback<LibraryBulkActions["unregister"]>(
    async (ids) => {
      const generation = generationRef.current;
      let result;
      try {
        result = await unregisterMutation.mutateAsync(ids);
      } catch (cause) {
        toast.error(apiErrorMessage(cause, "登録解除できませんでした"));
        return { failedIds: ids };
      }
      const deleted = result.deletedIds.length;
      if (deleted > 0 && generation === generationRef.current) {
        toast.show({
          message: countLabel(deleted, "登録解除しました", (n) => `${n}件を登録解除しました`),
          variant: "success",
          dismissOnUnmount: false,
        });
      }
      if (result.failedIds.length > 0) {
        toast.error(`${result.failedIds.length}件は登録解除できませんでした`);
      }
      return { failedIds: result.failedIds };
    },
    [unregisterMutation, toast],
  );

  const actions = useMemo(
    () => ({ setBookmark, addTag, unregister }),
    [setBookmark, addTag, unregister],
  );
  return (
    <LibraryBulkActionsContext.Provider value={actions}>
      {children}
    </LibraryBulkActionsContext.Provider>
  );
}

/** 変わらず、失敗もしなかった作品（すでにその値だった作品）があるか */
function hasUnchanged(
  ids: readonly string[],
  result: { changedIds: readonly string[]; failedIds: readonly string[] },
): boolean {
  return ids.length > result.changedIds.length + result.failedIds.length;
}

function failedMessage(count: number): string {
  return `${count}件は変更できませんでした`;
}

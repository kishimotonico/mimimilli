import { useEffect, useMemo, useRef, useTransition, type ReactNode } from "react";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { useQuery } from "@tanstack/react-query";
import type { NormalizedTag } from "@mimimilli/shared";
import { smartFoldersQueryOptions } from "../../smart-folder/queryOptions";
import { useToast } from "../../../shared/ui/useToast";
import { chipAddFailure } from "../model/chipGuard";
import {
  LibraryActionsContext,
  LibraryPendingContext,
  LibraryViewStateAtomContext,
} from "../model/libraryNavigationContext";
import { toLibraryFoldersState, toLibraryViewState } from "../model/libraryViewState";
import {
  addLibraryTagAtom,
  backToLibraryValueListAtom,
  clearLibraryTagsAtom,
  normalizeLibraryFolderAtom,
  openLibraryFolderAtom,
  openLibraryGroupValueAtom,
  openLibraryTagAtom,
  removeLibraryTagAtom,
  searchLibraryInAllAtom,
  selectLibraryGroupValueAtom,
  setLibraryGroupSortAtom,
  setLibrarySearchQueryAtom,
  setLibrarySortAtom,
} from "../model/navigationActions";
import {
  libraryFolderIdAtom,
  libraryGroupAtom,
  libraryViewRouteAtom,
} from "../model/navigationAtoms";
import type { LibraryActions } from "../model/libraryNavigationHooks";
import { CarriedSortSync } from "./CarriedSortSync";

/** ライブラリの操作・遷移中・状態を配る。transition の持ち主はここの1つだけ */
export function LibraryNavigationProvider({ children }: { children: ReactNode }) {
  const { data: folders, isError, error, refetch } = useQuery(smartFoldersQueryOptions);
  const [isPending, startTransition] = useTransition();

  const foldersState = useMemo(
    () => toLibraryFoldersState(folders, isError, error),
    [folders, isError, error],
  );
  const viewStateAtom = useMemo(
    () => atom((get) => toLibraryViewState(get(libraryViewRouteAtom), foldersState)),
    [foldersState],
  );

  const openFolder = useSetAtom(openLibraryFolderAtom);
  const openGroupValue = useSetAtom(openLibraryGroupValueAtom);
  const selectGroupValue = useSetAtom(selectLibraryGroupValueAtom);
  const removeTag = useSetAtom(removeLibraryTagAtom);
  const addTag = useSetAtom(addLibraryTagAtom);
  const openTag = useSetAtom(openLibraryTagAtom);
  const clearTags = useSetAtom(clearLibraryTagsAtom);
  const searchInAll = useSetAtom(searchLibraryInAllAtom);
  const setSearchQuery = useSetAtom(setLibrarySearchQueryAtom);
  const setSort = useSetAtom(setLibrarySortAtom);
  const setGroupSort = useSetAtom(setLibraryGroupSortAtom);
  const backToValueList = useSetAtom(backToLibraryValueListAtom);

  const normalizeFolder = useSetAtom(normalizeLibraryFolderAtom);
  const folderId = useAtomValue(libraryFolderIdAtom);
  const group = useAtomValue(libraryGroupAtom);
  const route = useAtomValue(libraryViewRouteAtom);
  const toast = useToast();
  const guardRef = useRef({ route, folders });
  guardRef.current = { route, folders };
  useEffect(() => {
    if (folders) normalizeFolder(folders);
  }, [folders, folderId, group, normalizeFolder]);

  const actions = useMemo<LibraryActions>(() => {
    const run = (action: () => void) =>
      startTransition(() => {
        action();
      });
    /** 足すと検索条件を組めなくなるタグは、理由を知らせて足さない */
    const guardedAdd = (tag: NormalizedTag): boolean => {
      const reason = chipAddFailure(guardRef.current.route, guardRef.current.folders, tag);
      if (reason === null) return true;
      toast.error(reason);
      return false;
    };
    return {
      openFolder: (id) => run(() => openFolder(id)),
      openGroupValue: (id, value) => run(() => openGroupValue(id, value)),
      selectGroupValue: (value) => run(() => selectGroupValue(value)),
      removeTag: (tag) => run(() => removeTag(tag)),
      addTag: (tag) => {
        if (guardedAdd(tag)) run(() => addTag(tag));
      },
      clickTag: (tag, { ctrlKey, metaKey }) => {
        if (!ctrlKey && !metaKey) {
          run(() => openTag(tag));
          return;
        }
        if (guardedAdd(tag)) run(() => addTag(tag));
      },
      clearTags: () => run(() => clearTags()),
      searchInAll: () => run(() => searchInAll()),
      setSearchQuery: (q) => run(() => setSearchQuery(q)),
      setSort: (sort, resolvedSort) => run(() => setSort(sort, resolvedSort)),
      setGroupSort: (groupSort) => run(() => setGroupSort(groupSort)),
      backToValueList: () => run(() => backToValueList()),
      refetchFolders: () => void refetch(),
    };
  }, [
    openFolder,
    openGroupValue,
    selectGroupValue,
    removeTag,
    addTag,
    toast,
    openTag,
    clearTags,
    searchInAll,
    setSearchQuery,
    setSort,
    setGroupSort,
    backToValueList,
    refetch,
  ]);

  return (
    <LibraryActionsContext.Provider value={actions}>
      <LibraryPendingContext.Provider value={isPending}>
        <LibraryViewStateAtomContext.Provider value={viewStateAtom}>
          <CarriedSortSync />
          {children}
        </LibraryViewStateAtomContext.Provider>
      </LibraryPendingContext.Provider>
    </LibraryActionsContext.Provider>
  );
}

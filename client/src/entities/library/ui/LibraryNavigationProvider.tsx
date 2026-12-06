import { useEffect, useMemo, useTransition, type ReactNode } from "react";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { useQuery } from "@tanstack/react-query";
import { smartFoldersQueryOptions } from "../../smart-folder/queryOptions";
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
import type { LibraryViewActions } from "../model/libraryNavigationHooks";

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
  useEffect(() => {
    if (folders) normalizeFolder(folders);
  }, [folders, folderId, group, normalizeFolder]);

  const actions = useMemo<LibraryViewActions>(() => {
    const run = (action: () => void) =>
      startTransition(() => {
        action();
      });
    return {
      openFolder: (id) => run(() => openFolder(id)),
      openGroupValue: (id, value) => run(() => openGroupValue(id, value)),
      selectGroupValue: (value) => run(() => selectGroupValue(value)),
      removeTag: (tag) => run(() => removeTag(tag)),
      addTag: (tag) => run(() => addTag(tag)),
      clickTag: (tag, { ctrlKey, metaKey }) =>
        run(() => (ctrlKey || metaKey ? addTag(tag) : openTag(tag))),
      clearTags: () => run(() => clearTags()),
      searchInAll: () => run(() => searchInAll()),
      setSearchQuery: (q) => run(() => setSearchQuery(q)),
      setSort: (sort) => run(() => setSort(sort)),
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
          {children}
        </LibraryViewStateAtomContext.Provider>
      </LibraryPendingContext.Provider>
    </LibraryActionsContext.Provider>
  );
}

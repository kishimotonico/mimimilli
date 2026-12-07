import { useEffect, useMemo, useTransition, type ReactNode } from "react";
import { atom, useAtomValue, useSetAtom, useStore } from "jotai";
import { useQuery } from "@tanstack/react-query";
import { EMPTY_QUERY, sameQuery, tryNormalizeQuery, type TagTerm } from "@mimimilli/shared";
import { smartFoldersQueryOptions } from "../../smart-folder/queryOptions";
import { useToast } from "../../../shared/ui/useToast";
import {
  LibraryActionsContext,
  LibraryPendingContext,
  LibraryViewStateAtomContext,
} from "../model/libraryNavigationContext";
import { toLibraryFoldersState, toLibraryViewState } from "../model/libraryViewState";
import {
  addLibraryTagAtom,
  backToLibraryValueListAtom,
  normalizeLibraryFolderAtom,
  openLibraryFolderAtom,
  openLibraryGroupValueAtom,
  narrowLibraryByKeywordAtom,
  openLibraryTagAtom,
  resetLibraryQueryAtom,
  searchLibraryInAllAtom,
  selectLibraryGroupValueAtom,
  setLibraryGroupSortAtom,
  setLibraryQueryAtom,
  setLibrarySortAtom,
} from "../model/navigationActions";
import {
  libraryFolderIdAtom,
  libraryGroupAtom,
  libraryViewRouteAtom,
} from "../model/navigationAtoms";
import type { LibraryActions } from "../model/libraryNavigationHooks";
import {
  changedQuery,
  type TagSide,
  placeTagTerm,
  replaceTagTerm,
  withKeyword,
} from "../model/queryEdits";
import { removeChip } from "../queryChips";
import { LibraryRouteSync } from "./LibraryRouteSync";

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

  const store = useStore();
  const openFolder = useSetAtom(openLibraryFolderAtom);
  const openGroupValue = useSetAtom(openLibraryGroupValueAtom);
  const selectGroupValue = useSetAtom(selectLibraryGroupValueAtom);
  const setQuery = useSetAtom(setLibraryQueryAtom);
  const resetQuery = useSetAtom(resetLibraryQueryAtom);
  const addTag = useSetAtom(addLibraryTagAtom);
  const openTag = useSetAtom(openLibraryTagAtom);
  const narrowByKeyword = useSetAtom(narrowLibraryByKeywordAtom);
  const searchInAll = useSetAtom(searchLibraryInAllAtom);
  const setSort = useSetAtom(setLibrarySortAtom);
  const setGroupSort = useSetAtom(setLibraryGroupSortAtom);
  const backToValueList = useSetAtom(backToLibraryValueListAtom);

  const normalizeFolder = useSetAtom(normalizeLibraryFolderAtom);
  const folderId = useAtomValue(libraryFolderIdAtom);
  const group = useAtomValue(libraryGroupAtom);
  const toast = useToast();
  useEffect(() => {
    if (folders) normalizeFolder(folders);
  }, [folders, folderId, group, normalizeFolder]);

  const actions = useMemo<LibraryActions>(() => {
    const run = (action: () => void) =>
      startTransition(() => {
        action();
      });
    /** 操作の時点の、解決済みのビュー。一覧が揃うまでは無い */
    const readView = () => {
      const state = store.get(viewStateAtom);
      return state.foldersStatus === "ready" ? state.view : null;
    };
    /** 足すと検索条件を組めなくなるタグ（上限超え）は、理由を知らせて足さない */
    const add = (term: TagTerm, side: TagSide) => {
      const view = readView();
      if (view === null) return;
      const result = placeTagTerm(view.query, term, side);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      run(() => addTag(view.folder.query, term, side));
    };
    return {
      openFolder: (id) => run(() => openFolder(id)),
      openGroupValue: (id, value) => run(() => openGroupValue(id, value)),
      selectGroupValue: (value) => run(() => selectGroupValue(value)),
      removeChip: (chip) => {
        const view = readView();
        if (view === null) return;
        const next = removeChip(view.query, chip);
        run(() => setQuery(view.folder.query, next, "push"));
      },
      placeTag: add,
      replaceTag: (from, to) => {
        const view = readView();
        if (view === null) return;
        const result = replaceTagTerm(view.query, from, to);
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        run(() => setQuery(view.folder.query, result.query, "push"));
      },
      openTagTerm: (term) => run(() => openTag(term)),
      narrowByKeyword: (terms) => {
        const view = readView();
        if (view === null) return { ok: false, message: "一覧を読み込み中です" };
        const base = view.kind === "value-list" ? EMPTY_QUERY : view.query;
        const result = withKeyword(base, terms);
        if (!result.ok) return { ok: false, message: result.message };
        run(() =>
          narrowByKeyword(
            view.folder.query,
            terms,
            view.kind === "value-list" ? "value-list" : "works",
          ),
        );
        return { ok: true };
      },
      clickTag: (tag, { ctrlKey, metaKey }) => {
        if (!ctrlKey && !metaKey) {
          run(() => openTag({ kind: "tag", tag }));
          return;
        }
        add({ kind: "tag", tag }, "all");
      },
      editField: (field, value, history) => {
        const view = readView();
        if (view === null) return { ok: false, message: "一覧を読み込み中です" };
        const result = tryNormalizeQuery({ ...view.query, [field]: value });
        if (!result.ok) return { ok: false, message: result.message };
        const changed = !sameQuery(view.query, result.query);
        if (changed) run(() => setQuery(view.folder.query, result.query, history));
        return { ok: true, changed };
      },
      applyQuery: (query) => {
        const view = readView();
        if (view === null) return { ok: false, message: "一覧を読み込み中です" };
        const result = tryNormalizeQuery(query);
        if (!result.ok) return { ok: false, message: result.message };
        const changed = !sameQuery(view.query, result.query);
        if (changed) run(() => setQuery(view.folder.query, result.query, "push"));
        return { ok: true, changed };
      },
      resetQuery: () => {
        const view = readView();
        if (view !== null) run(() => resetQuery(view.kind));
      },
      restoreField: (field) => {
        const view = readView();
        if (view === null) return;
        const next = tryNormalizeQuery({ ...view.query, [field]: view.folder.query[field] });
        if (next.ok) run(() => setQuery(view.folder.query, next.query, "push"));
      },
      searchInAll: () => {
        const view = readView();
        if (view === null) return;
        const carried = changedQuery(view.folder.query, view.query);
        run(() => searchInAll(carried));
      },
      setSort: (sort, resolvedSort) => run(() => setSort(sort, resolvedSort)),
      setGroupSort: (groupSort) => run(() => setGroupSort(groupSort)),
      backToValueList: () => run(() => backToValueList()),
      refetchFolders: () => void refetch(),
    };
  }, [
    store,
    viewStateAtom,
    openFolder,
    openGroupValue,
    selectGroupValue,
    setQuery,
    resetQuery,
    addTag,
    toast,
    openTag,
    narrowByKeyword,
    searchInAll,
    setSort,
    setGroupSort,
    backToValueList,
    refetch,
  ]);

  return (
    <LibraryActionsContext.Provider value={actions}>
      <LibraryPendingContext.Provider value={isPending}>
        <LibraryViewStateAtomContext.Provider value={viewStateAtom}>
          <LibraryRouteSync />
          {children}
        </LibraryViewStateAtomContext.Provider>
      </LibraryPendingContext.Provider>
    </LibraryActionsContext.Provider>
  );
}

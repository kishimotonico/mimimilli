import { useAtomValue, useSetAtom } from "jotai";
import { useQuery } from "@tanstack/react-query";
import { appModeAtom, setAppModeAtom } from "../../../entities/navigation/model/appRouteStore";
import { libraryTotalQueryOptions } from "../../../entities/work/libraryTotalQueryOptions";
import { useTagPrefixes } from "../../../entities/tag/useTagPrefixes";
import { computeCollectionStatsDisplay } from "../model/libraryPresentation";
import { isRefined } from "../model/saveSearch";
import { useOpenSaveDialog } from "../model/useSaveSearch";
import type { SmartFolder } from "@mimimilli/shared";
import type { LibraryViewState } from "../../../entities/library/model/libraryViewState";
import {
  useGetLibraryView,
  useLibraryActions,
  useLibraryViewSelect,
} from "../../../entities/library/model/useLibraryNavigation";
import { shallowEqual } from "../../../shared/lib/shallowEqual";
import { useLibraryBulkActions } from "../../../widgets/work-list/ui/WorkBulkActionsProvider";
import LibrarySidebarPanel, { type SidebarFolders } from "./LibrarySidebarPanel";

type SidebarViewState =
  | {
      status: "ready";
      folders: SmartFolder[];
      activeFolderId: string;
      activeGroup: string | null;
      filtered: boolean;
    }
  | { status: "pending" }
  | { status: "error" };

function selectSidebarState(state: LibraryViewState): SidebarViewState {
  if (state.foldersStatus !== "ready") return { status: state.foldersStatus };
  const { folders, view } = state;
  return {
    status: "ready",
    folders,
    activeFolderId: view.folder.id,
    activeGroup: view.kind === "works" ? view.group : null,
    filtered: isRefined(view),
  };
}

/** ライブラリ・作品ページの左に出るサイドバー1本（ADR-0041）。シェルのスロットへ渡す */
export default function LibrarySidebar() {
  const sidebar = useLibraryViewSelect(selectSidebarState, shallowEqual);
  const actions = useLibraryActions();
  const bulk = useLibraryBulkActions();
  const openSaveDialog = useOpenSaveDialog(useGetLibraryView());
  const mode = useAtomValue(appModeAtom);
  const setAppMode = useSetAtom(setAppModeAtom);
  const { tagPrefixes } = useTagPrefixes();
  const totalQuery = useQuery(libraryTotalQueryOptions);
  const stats = computeCollectionStatsDisplay(
    totalQuery.isLoading,
    totalQuery.isError,
    totalQuery.data?.total,
    totalQuery.data?.stats,
  );

  const folders: SidebarFolders =
    sidebar.status === "ready"
      ? { status: "ready", folders: sidebar.folders }
      : sidebar.status === "error"
        ? { status: "error", onRetry: actions.refetchFolders }
        : { status: "pending" };
  const ready = sidebar.status === "ready" ? sidebar : null;
  const activeFolderId = ready?.activeFolderId ?? null;

  return (
    <LibrarySidebarPanel
      folders={folders}
      activeFolderId={activeFolderId}
      activeGroup={ready?.activeGroup ?? null}
      tagPrefixes={tagPrefixes}
      stats={stats}
      filtered={ready?.filtered ?? false}
      onSaveSearch={openSaveDialog}
      onOpenFolder={(folderId) => {
        // 作品ページから元のスマートフォルダーの行を押したときは、保持している状態のまま戻る
        if (mode !== "library" && folderId === activeFolderId) setAppMode("library");
        else actions.openFolder(folderId);
      }}
      onOpenGroupValue={actions.openGroupValue}
      onAddTag={actions.addTag}
      onDropWorks={(action, ids) => {
        if (action.kind === "bookmark") void bulk.setBookmark(ids, true);
        else void bulk.addTag(ids, action.tag);
      }}
    />
  );
}

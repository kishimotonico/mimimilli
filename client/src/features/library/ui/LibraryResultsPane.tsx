import { useCallback, useState, type ComponentProps } from "react";
import { AnimatePresence } from "motion/react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { NormalizedTag, Work } from "@mimimilli/shared";
import type { ReadyLibraryNavigation } from "../model/useLibraryNavigation";
import { workSelectionScopeKey } from "../model/folderWorksRequest";
import WorksEmptyState from "./WorksEmptyState";
import WorkBackgroundMenuItems from "./WorkBackgroundMenuItems";
import type { useLibraryPreviewActions } from "../model/useLibraryPreviewActions";
import WorkGrid from "./WorkGrid";
import WorkListPane from "./WorkListPane";
import PreviewPaneSlide from "./PreviewPaneSlide";
import WorkBulkUnregisterFlow from "./WorkBulkUnregisterFlow";
import type { WorkResultsProps } from "./workResultsProps";
import { DataIntegrityWarningBanner } from "./DataIntegrityWarningBanner";
import { HasErrorBulkUnregisterBanner } from "./HasErrorBulkUnregisterBanner";
import type LibraryWorksBoundary from "./LibraryWorksBoundary";

type WorksResult = Parameters<ComponentProps<typeof LibraryWorksBoundary>["children"]>[0];

interface LibraryResultsPaneProps {
  nav: ReadyLibraryNavigation;
  result: WorksResult;
  worksQueryKey: string;
  isPending: boolean;
  showGrid: boolean;
  dockedBarActive: boolean;
  isErrorRow: boolean;
  missingWorksCount: number | undefined;
  searchQuery: string;
  onClearSearch: () => void;
  selectedWork: Work | null;
  workDetailQuery: Pick<UseQueryResult<Work>, "isPending" | "isError" | "refetch">;
  previewActions: ReturnType<typeof useLibraryPreviewActions>;
  onTagClick: (tag: NormalizedTag, opts: { ctrlKey: boolean; metaKey: boolean }) => void;
  workIds: WorkResultsProps["workIds"];
}

/** LibraryWorksBoundary配下の結果面（バナー・作品一覧・選択中作品プレビュー）をまとめる。 */
export default function LibraryResultsPane({
  nav,
  result,
  worksQueryKey,
  isPending,
  showGrid,
  dockedBarActive,
  isErrorRow,
  missingWorksCount,
  searchQuery,
  onClearSearch,
  selectedWork,
  workDetailQuery,
  previewActions,
  onTagClick,
  workIds,
}: LibraryResultsPaneProps) {
  const [unregisterIds, setUnregisterIds] = useState<readonly string[] | null>(null);
  const startUnregister = useCallback(
    (ids: readonly string[]) => setUnregisterIds((current) => current ?? ids),
    [],
  );

  const resultsBanner = isErrorRow ? (
    <div className="flex flex-col gap-2">
      <DataIntegrityWarningBanner />
      <HasErrorBulkUnregisterBanner missingCount={missingWorksCount} />
    </div>
  ) : undefined;

  const workResultsProps: WorkResultsProps = {
    works: result.works,
    selectionScopeKey: workSelectionScopeKey(nav.view),
    worksQueryKey,
    isPending,
    dockedBarActive,
    pagination: {
      hasNextPage: result.hasNextPage,
      worksTotal: result.worksTotal,
      isFetchingNextPage: result.isFetchingNextPage,
      onLoadMore: () => void result.fetchNextPage(),
    },
    emptyState: (
      <WorksEmptyState
        variant={showGrid ? "grid" : "list"}
        view={nav.view}
        searchQuery={searchQuery}
        onClearSearch={onClearSearch}
        onSearchInAll={nav.searchInAll}
        onClearTags={nav.clearTags}
      />
    ),
    backgroundMenuItems: (context) => <WorkBackgroundMenuItems view={nav.view} {...context} />,
    workIds,
    unregister: { start: startUnregister, busy: unregisterIds !== null },
  };

  return (
    <>
      {/* チップ列と同じ理由で .mll-results の外（.mll-resultspane の通常フロー）に置く。
          プレビューが右からスライドインしても結果面の幅が縮むだけで隠れない。 */}
      {resultsBanner}
      <div className="mll-results">
        <div className="mll-results__content">
          {showGrid ? <WorkGrid {...workResultsProps} /> : <WorkListPane {...workResultsProps} />}
        </div>

        {/* 作品選択時のみスライドイン（ADR-0012 §3）。list/grid どちらでも同じ配線。
            selectedWorkId が非nullの間だけマウントする境界にすることで、退出中も
            AnimatePresenceが凍結した最後のselectedWorkを表示し続ける（RQキャッシュへの
            暗黙依存を断つ）。 */}
        <AnimatePresence>
          {nav.selectedWorkId !== null && (
            <PreviewPaneSlide
              key="preview"
              onClose={() => nav.selectWork(null)}
              selectedWork={selectedWork}
              isSelectedWorkLoading={workDetailQuery.isPending}
              isSelectedWorkError={workDetailQuery.isError}
              onRetrySelectedWork={workDetailQuery.refetch}
              playingTrackIndex={previewActions.playingTrackIndexForSelected}
              isPlaybackActive={previewActions.isPlaybackActive}
              onTagClick={onTagClick}
              view={nav.view}
              searchQuery={searchQuery}
              onOpenWorkPage={previewActions.handleOpenWorkPage}
            />
          )}
        </AnimatePresence>
      </div>
      {unregisterIds && (
        <WorkBulkUnregisterFlow
          ids={unregisterIds}
          view={nav.view}
          works={result.works}
          onDone={() => setUnregisterIds(null)}
        />
      )}
    </>
  );
}

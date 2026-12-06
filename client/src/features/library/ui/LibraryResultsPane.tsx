import { useCallback, useState, type ComponentProps } from "react";
import type { NormalizedTag } from "@mimimilli/shared";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";
import { useLibraryActions } from "../../../entities/library/model/libraryNavigationHooks";
import { viewSelectionScopeKey } from "../../../entities/library/model/folderWorksRequest";
import WorkGrid from "../../../widgets/work-list/ui/WorkGrid";
import WorkListPane from "../../../widgets/work-list/ui/WorkListPane";
import LibraryPreviewSlot from "./LibraryPreviewSlot";
import WorkBulkUnregisterFlow from "./WorkBulkUnregisterFlow";
import WorksEmptyState from "./WorksEmptyState";
import WorkBackgroundMenuItems from "./WorkBackgroundMenuItems";
import type { WorkResultsProps } from "../../../widgets/work-list/ui/workResultsProps";
import { DataIntegrityWarningBanner } from "./DataIntegrityWarningBanner";
import { HasErrorBulkUnregisterBanner } from "./HasErrorBulkUnregisterBanner";
import type LibraryWorksBoundary from "./LibraryWorksBoundary";

type WorksResult = Parameters<ComponentProps<typeof LibraryWorksBoundary>["children"]>[0];

interface LibraryResultsPaneProps {
  view: ResolvedLibraryView;
  result: WorksResult;
  worksQueryKey: string;
  isPending: boolean;
  showGrid: boolean;
  dockedBarActive: boolean;
  isErrorRow: boolean;
  missingWorksCount: number | undefined;
  searchQuery: string;
  onClearSearch: () => void;
  onTagClick: (tag: NormalizedTag, opts: { ctrlKey: boolean; metaKey: boolean }) => void;
  workIds: WorkResultsProps["workIds"];
}

/** LibraryWorksBoundary配下の結果面（バナー・作品一覧・選択中作品プレビュー）をまとめる。 */
export default function LibraryResultsPane({
  view,
  result,
  worksQueryKey,
  isPending,
  showGrid,
  dockedBarActive,
  isErrorRow,
  missingWorksCount,
  searchQuery,
  onClearSearch,
  onTagClick,
  workIds,
}: LibraryResultsPaneProps) {
  const { searchInAll, clearTags } = useLibraryActions();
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
    selectionScopeKey: viewSelectionScopeKey(view),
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
        view={view}
        searchQuery={searchQuery}
        onClearSearch={onClearSearch}
        onSearchInAll={searchInAll}
        onClearTags={clearTags}
      />
    ),
    backgroundMenuItems: (context) => <WorkBackgroundMenuItems view={view} {...context} />,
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

        <LibraryPreviewSlot view={view} searchQuery={searchQuery} onTagClick={onTagClick} />
      </div>
      {unregisterIds && (
        <WorkBulkUnregisterFlow
          ids={unregisterIds}
          view={view}
          works={result.works}
          onDone={() => setUnregisterIds(null)}
        />
      )}
    </>
  );
}

import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { isHasErrorOnly, normalizeSearchQuery } from "@mimimilli/shared";
import { hasChipOrSearchRefinement } from "../../../entities/library/refinement";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";
import {
  useLibraryActions,
  useLibraryPending,
  useLibraryViewState,
  type LibraryViewActions,
} from "../../../entities/library/model/useLibraryNavigation";
import { libraryViewModeAtom } from "../model/atoms";
import { buildEmptyWorksMessage } from "../model/emptyWorks";
import {
  useLibraryDebouncedSearchQuery,
  useLibrarySupportingQueries,
  useLibraryWorkIds,
  useMissingWorksCountQuery,
} from "../model/useLibraryQueries";
import { useSaveSearch } from "../model/useSaveSearch";
import {
  clearWorkSelectionAtom,
  workSelectionCountAtom,
  workSelectionIsMultiAtom,
} from "../model/workSelectionAtoms";
import { folderWorksResetKey } from "../model/folderWorksRequest";
import GroupValueList from "./GroupValueList";
import { getGroupByLabel } from "../../../entities/library/smartFolderDefinitions";
import FilterChipBand, { type FilterChipBandProps } from "./FilterChipBand";
import LibrarySelectionEffects from "./LibrarySelectionEffects";
import RefinementActions from "./RefinementActions";
import LibraryResultsPane from "./LibraryResultsPane";
import LibraryWorksBoundary from "./LibraryWorksBoundary";
import CollectionStatus from "../../../shared/ui/CollectionStatus";

interface LibraryViewProps {
  /** 画面下張り付きの再生バーが表示中か（結果面の末尾余白の確保に使う） */
  dockedBarActive: boolean;
}

/** スマートフォルダー一覧を取れるまで・取れなかったときは、結果面に状態を出す（サイドバーは自分で出す） */
export default function LibraryView({ dockedBarActive }: LibraryViewProps) {
  const state = useLibraryViewState();
  const { refetchFolders } = useLibraryActions();
  if (state.foldersStatus === "ready") {
    return <LibraryViewBody view={state.view} dockedBarActive={dockedBarActive} />;
  }
  const isError = state.foldersStatus === "error";
  return (
    <div className="mll-resultspane">
      <div className="mll-results">
        <div className="mll-results__content">
          <CollectionStatus
            variant="list"
            kind={isError ? "error" : "loading"}
            message={isError ? (state.foldersError ?? undefined) : undefined}
            onRetry={isError ? refetchFolders : undefined}
          />
        </div>
      </div>
    </div>
  );
}

/** 作品の選択数を読む。結果面の親から切り離し、選択の増減でチップ列だけを描き直す */
function SelectionChipBand(props: Omit<FilterChipBandProps, "selection">) {
  const count = useAtomValue(workSelectionCountAtom);
  const clear = useSetAtom(clearWorkSelectionAtom);
  return <FilterChipBand {...props} selection={{ count, onClear: () => clear() }} />;
}

function LibraryViewBody({
  view,
  dockedBarActive,
}: LibraryViewProps & { view: ResolvedLibraryView }) {
  const actions = useLibraryActions();
  const isPending = useLibraryPending();
  const searchQuery = view.q;
  const debouncedSearchQuery = useLibraryDebouncedSearchQuery(searchQuery);
  const viewMode = useAtomValue(libraryViewModeAtom);

  const {
    groupValueItems,
    isGroupValuesLoading,
    isGroupValuesError,
    tagPrefixes,
    isTagPrefixesError,
    refetchTagPrefixes,
    refetchGroupValues,
  } = useLibrarySupportingQueries(view, debouncedSearchQuery);
  const [noResultsKey, setNoResultsKey] = useState<string | null>(null);
  // 0件と報告された一覧が、route の今の一覧と同じときだけ「絞り込みで0件」とする。デバウンス中や
  // 戻る・進むの直後に、前の一覧の結果を引きずらない
  const isNoResultsDueToFilter =
    view.kind === "works" && noResultsKey === folderWorksResetKey(view, view.q);
  const [worksTotal, setWorksTotal] = useState<number | undefined>(undefined);

  const isErrorRow = view.kind === "works" && isHasErrorOnly(view.condition);
  const missingWorksCountQuery = useMissingWorksCountQuery(isErrorRow);

  const valueListEmptyState =
    view.kind === "value-list" ? buildValueListEmptyState(view, actions) : undefined;

  const showGrid = viewMode === "grid";
  const saveSearch = useSaveSearch(view);
  const isMultiSelected = useAtomValue(workSelectionIsMultiAtom);
  const workIds = useLibraryWorkIds(view, debouncedSearchQuery, isMultiSelected);

  return (
    <>
      <div className="mll-resultspane" data-results-pane tabIndex={-1}>
        {
          // チップ列は結果面の常設ヘッダーとして .mll-results の外に置く。
          // .mll-results 内側の作品プレビューは絶対配置でスライドインするため、
          // 同じ .mll-results に同居させるとプレビューの下に隠れて操作できなくなる。
          <SelectionChipBand
            tagPrefixes={tagPrefixes}
            selectedTags={view.selectedTags}
            groupValueScope={{
              folderId: view.folder.id,
              group: view.kind === "works" ? view.group : null,
              tags: view.selectedTags,
              q: debouncedSearchQuery,
            }}
            onAddTag={actions.addTag}
            onRemoveTag={actions.removeTag}
            worksTotal={view.kind === "works" ? worksTotal : undefined}
            valueList={
              view.kind === "value-list"
                ? {
                    label: getGroupByLabel(view.groupBy, tagPrefixes),
                    count: groupValueItems.length,
                  }
                : undefined
            }
            save={
              saveSearch.offer
                ? {
                    offer: saveSearch.offer,
                    folderName: view.folder.name,
                    onSave: saveSearch.openSaveDialog,
                    onOverwrite: () => void saveSearch.overwrite(),
                  }
                : undefined
            }
          />
        }
        {view.kind === "value-list" ? (
          <div className="mll-results">
            <div className="mll-results__content">
              <GroupValueList
                groupBy={view.groupBy}
                sort={view.groupSort}
                onSortChange={actions.setGroupSort}
                groupValueItems={groupValueItems}
                tagPrefixes={tagPrefixes}
                isGroupValuesLoading={isGroupValuesLoading}
                isGroupValuesError={isGroupValuesError}
                isTagPrefixesError={isTagPrefixesError}
                onSelectValue={actions.selectGroupValue}
                onRetryGroupValues={refetchGroupValues}
                onRetryTagPrefixes={refetchTagPrefixes}
                emptyState={valueListEmptyState}
              />
            </div>
          </div>
        ) : (
          <LibraryWorksBoundary
            view={view}
            searchQuery={debouncedSearchQuery}
            viewMode={viewMode}
            isPending={isPending}
            onNoResultsChange={setNoResultsKey}
            onWorksTotalChange={setWorksTotal}
          >
            {(result, isPending) => (
              <LibraryResultsPane
                workIds={workIds}
                view={view}
                result={result}
                worksQueryKey={folderWorksResetKey(view, debouncedSearchQuery)}
                isPending={isPending}
                showGrid={showGrid}
                dockedBarActive={dockedBarActive}
                isErrorRow={isErrorRow}
                missingWorksCount={missingWorksCountQuery.data}
                searchQuery={searchQuery}
                onClearSearch={() => actions.setSearchQuery("")}
                onTagClick={actions.clickTag}
              />
            )}
          </LibraryWorksBoundary>
        )}
      </div>
      <LibrarySelectionEffects
        view={view}
        isNoResultsDueToFilter={isNoResultsDueToFilter}
        knownIds={workIds.data?.ids}
      />
    </>
  );
}

/** 値一覧が0件のとき、絞り込みが原因なら「すべて」で探す操作などを添える */
function buildValueListEmptyState(view: ResolvedLibraryView, actions: LibraryViewActions) {
  if (!hasChipOrSearchRefinement(view)) return undefined;
  const query = normalizeSearchQuery(view.q);
  return {
    message: buildEmptyWorksMessage(query, view.selectedTags.length > 0),
    action: (
      <RefinementActions
        folderId={view.folder.id}
        hasQuery={query !== ""}
        hasSelectedTags={view.selectedTags.length > 0}
        onSearchInAll={actions.searchInAll}
        onClearSearch={() => actions.setSearchQuery("")}
        onClearTags={actions.clearTags}
      />
    ),
  };
}

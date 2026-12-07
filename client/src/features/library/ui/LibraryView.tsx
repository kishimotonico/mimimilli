import { useAtomValue, useSetAtom } from "jotai";
import { normalizeSearchQuery } from "@mimimilli/shared";
import { folderShape, isErrorOnly } from "../../../entities/library/folderShape";
import { hasChipOrSearchRefinement } from "../../../entities/library/refinement";
import type { ResolvedLibraryView, WorksView } from "../../../entities/library/resolveLibraryView";
import {
  useLibraryActions,
  useLibraryPending,
  useLibraryViewState,
  type LibraryActions,
} from "../../../entities/library/model/libraryNavigationHooks";
import { libraryViewModeAtom } from "../model/atoms";
import { buildEmptyWorksMessage } from "../model/emptyWorks";
import { useLibraryDebouncedSearchQuery } from "../../../entities/library/model/useLibraryDebouncedSearchQuery";
import {
  useLibrarySupportingQueries,
  useLibraryWorkIds,
  useLibraryWorksSummary,
  useMissingWorksCountQuery,
} from "../model/useLibraryQueries";
import { useSaveSearch } from "../model/useSaveSearch";
import {
  clearWorkSelectionAtom,
  workSelectionCountAtom,
  workSelectionIsMultiAtom,
} from "../../../entities/library/model/workSelectionAtoms";
import {
  folderWorksResetKey,
  viewListScopeKey,
} from "../../../entities/library/model/folderWorksRequest";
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

type ChipBandBaseProps = Omit<FilterChipBandProps, "selection" | "worksTotal" | "valueList">;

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
  const debouncedSearchQuery = useLibraryDebouncedSearchQuery(view.q, viewListScopeKey(view));
  const supporting = useLibrarySupportingQueries(view, debouncedSearchQuery);
  const saveSearch = useSaveSearch(view);

  const band: ChipBandBaseProps = {
    tagPrefixes: supporting.tagPrefixes,
    selectedTags: view.selectedTags,
    groupValueScope: {
      query: view.folder.query,
      group:
        view.kind === "works" && view.group !== null && view.groupBy !== null
          ? { by: view.groupBy, value: view.group }
          : null,
      tags: view.selectedTags,
      q: debouncedSearchQuery,
    },
    onAddTag: actions.addTag,
    onRemoveTag: actions.removeTag,
    save: saveSearch.offer
      ? {
          offer: saveSearch.offer,
          folderName: view.folder.name,
          onSave: saveSearch.openSaveDialog,
          onOverwrite: () => void saveSearch.overwrite(),
        }
      : undefined,
  };

  const summary = useLibraryWorksSummary(view.kind === "works" ? view : null, debouncedSearchQuery);

  return (
    <div className="mll-resultspane" data-results-pane tabIndex={-1}>
      {
        // チップ列は結果面の常設ヘッダーとして .mll-results の外に置く。
        // .mll-results 内側の作品プレビューは絶対配置でスライドインするため、
        // 同じ .mll-results に同居させるとプレビューの下に隠れて操作できなくなる。
        // 結果の種類が替わっても DOM（フォーカス）を保つため、分岐の外に1つだけ置く
        <SelectionChipBand
          {...band}
          {...(view.kind === "value-list"
            ? {
                valueList: {
                  label: getGroupByLabel(view.groupBy, supporting.tagPrefixes),
                  count: supporting.groupValueItems.length,
                },
              }
            : { worksTotal: summary.total })}
        />
      }
      {view.kind === "value-list" ? (
        <ValueListResults view={view} supporting={supporting} />
      ) : (
        <WorksResults
          view={view}
          summary={summary}
          debouncedSearchQuery={debouncedSearchQuery}
          dockedBarActive={dockedBarActive}
        />
      )}
    </div>
  );
}

function ValueListResults({
  view,
  supporting,
}: {
  view: Extract<ResolvedLibraryView, { kind: "value-list" }>;
  supporting: ReturnType<typeof useLibrarySupportingQueries>;
}) {
  const actions = useLibraryActions();
  const { groupValueItems, tagPrefixes } = supporting;
  return (
    <>
      <div className="mll-results">
        <div className="mll-results__content">
          <GroupValueList
            groupBy={view.groupBy}
            sort={view.groupSort}
            onSortChange={actions.setGroupSort}
            groupValueItems={groupValueItems}
            tagPrefixes={tagPrefixes}
            isGroupValuesLoading={supporting.isGroupValuesLoading}
            isGroupValuesError={supporting.isGroupValuesError}
            isTagPrefixesError={supporting.isTagPrefixesError}
            onSelectValue={actions.selectGroupValue}
            onRetryGroupValues={supporting.refetchGroupValues}
            onRetryTagPrefixes={supporting.refetchTagPrefixes}
            emptyState={buildValueListEmptyState(view, actions)}
          />
        </div>
      </div>
      <LibrarySelectionEffects isNoResultsDueToFilter={false} knownIds={undefined} />
    </>
  );
}

function WorksResults({
  view,
  summary,
  debouncedSearchQuery,
  dockedBarActive,
}: {
  view: WorksView;
  summary: ReturnType<typeof useLibraryWorksSummary>;
  debouncedSearchQuery: string;
  dockedBarActive: boolean;
}) {
  const actions = useLibraryActions();
  const isPending = useLibraryPending();
  const viewMode = useAtomValue(libraryViewModeAtom);
  // 表示している（間引いた検索語の）一覧が、route の今の一覧と同じときだけ「絞り込みで0件」とする。
  // デバウンス中や戻る・進むの直後に、前の一覧の結果を引きずらない
  const isNoResultsDueToFilter =
    summary.isEmpty &&
    hasChipOrSearchRefinement({ selectedTags: view.selectedTags, q: debouncedSearchQuery }) &&
    folderWorksResetKey(view, debouncedSearchQuery) === folderWorksResetKey(view, view.q);

  const isErrorRow = isErrorOnly(folderShape(view.folder.query));
  const missingWorksCountQuery = useMissingWorksCountQuery(isErrorRow);
  const isMultiSelected = useAtomValue(workSelectionIsMultiAtom);
  const workIds = useLibraryWorkIds(view, debouncedSearchQuery, isMultiSelected);

  return (
    <>
      <LibraryWorksBoundary
        view={view}
        searchQuery={debouncedSearchQuery}
        viewMode={viewMode}
        isPending={isPending}
      >
        {(result, isPending) => (
          <LibraryResultsPane
            workIds={workIds}
            view={view}
            result={result}
            worksQueryKey={folderWorksResetKey(view, debouncedSearchQuery)}
            isPending={isPending}
            showGrid={viewMode === "grid"}
            dockedBarActive={dockedBarActive}
            isErrorRow={isErrorRow}
            missingWorksCount={missingWorksCountQuery.data}
            searchQuery={view.q}
            onClearSearch={() => actions.setSearchQuery("")}
            onTagClick={actions.clickTag}
          />
        )}
      </LibraryWorksBoundary>
      <LibrarySelectionEffects
        isNoResultsDueToFilter={isNoResultsDueToFilter}
        knownIds={workIds.data?.ids}
      />
    </>
  );
}

/** 値一覧が0件のとき、絞り込みが原因なら「すべて」で探す操作などを添える */
function buildValueListEmptyState(view: ResolvedLibraryView, actions: LibraryActions) {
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

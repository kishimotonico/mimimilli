import { useAtomValue, useSetAtom } from "jotai";
import { defaultGroupSort, formatKeyword } from "@mimimilli/shared";
import { folderShape, isErrorOnly } from "../../../entities/library/folderShape";
import type { ResolvedLibraryView, WorksView } from "../../../entities/library/resolveLibraryView";
import {
  useLibraryActions,
  useLibraryPending,
  useLibraryViewState,
  type LibraryActions,
} from "../../../entities/library/model/libraryNavigationHooks";
import { libraryViewModeAtom } from "../model/atoms";
import { buildEmptyWorksMessage } from "../model/emptyWorks";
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
import { folderWorksResetKey } from "../../../entities/library/model/folderWorksRequest";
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
  const supporting = useLibrarySupportingQueries(view);
  const saveSearch = useSaveSearch(view);

  const band: ChipBandBaseProps = {
    tagPrefixes: supporting.tagPrefixes,
    query: view.query,
    savedQuery: view.folder.query,
    groupValueScope: {
      query: view.query,
      definition: view.folder.query,
      group:
        view.kind === "works" && view.group !== null && view.groupBy !== null
          ? { by: view.groupBy, value: view.group }
          : null,
    },
    selectedValue:
      view.kind === "works" && view.group !== null && view.groupBy !== null
        ? {
            groupBy: view.groupBy,
            groupSort: view.groupSort ?? defaultGroupSort(view.groupBy),
            value: view.group,
          }
        : undefined,
    conditionsView: view,
    onPlaceTag: actions.placeTag,
    onReplaceTag: actions.replaceTag,
    onRemoveChip: actions.removeChip,
    save:
      saveSearch.ops.length > 0
        ? {
            ops: saveSearch.ops,
            folderName: view.folder.name,
            onSave: saveSearch.openSaveDialog,
            onOverwrite: () => void saveSearch.overwrite(),
            onReset: saveSearch.reset,
          }
        : undefined,
  };

  const summary = useLibraryWorksSummary(view.kind === "works" ? view : null);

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
        <WorksResults view={view} summary={summary} dockedBarActive={dockedBarActive} />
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
  dockedBarActive,
}: {
  view: WorksView;
  summary: ReturnType<typeof useLibraryWorksSummary>;
  dockedBarActive: boolean;
}) {
  const actions = useLibraryActions();
  const isPending = useLibraryPending();
  const viewMode = useAtomValue(libraryViewModeAtom);
  // 保存と違う条件で0件のときだけ「絞り込みで0件」とする
  const isNoResultsDueToFilter = summary.isEmpty && view.modified;

  const isErrorRow = isErrorOnly(folderShape(view.folder.query));
  const missingWorksCountQuery = useMissingWorksCountQuery(isErrorRow);
  const isMultiSelected = useAtomValue(workSelectionIsMultiAtom);
  const workIds = useLibraryWorkIds(view, isMultiSelected);

  return (
    <>
      <LibraryWorksBoundary view={view} viewMode={viewMode} isPending={isPending}>
        {(result, isPending) => (
          <LibraryResultsPane
            workIds={workIds}
            view={view}
            result={result}
            worksQueryKey={folderWorksResetKey(view)}
            isPending={isPending}
            showGrid={viewMode === "grid"}
            dockedBarActive={dockedBarActive}
            isErrorRow={isErrorRow}
            missingWorksCount={missingWorksCountQuery.data}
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
  if (!view.modified) return undefined;
  const query =
    view.changed.includes("keyword") && view.query.keyword !== null
      ? formatKeyword(view.query.keyword)
      : "";
  const hasSelectedTags = view.changed.includes("tags");
  return {
    message: buildEmptyWorksMessage(query, hasSelectedTags),
    action: (
      <RefinementActions
        folderId={view.folder.id}
        hasQuery={query !== ""}
        hasSelectedTags={hasSelectedTags}
        onSearchInAll={actions.searchInAll}
        onClearSearch={() => actions.restoreField("keyword")}
        onClearTags={() => actions.restoreField("tags")}
      />
    ),
  };
}

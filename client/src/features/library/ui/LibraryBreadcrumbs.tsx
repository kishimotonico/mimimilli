import { useId, useState } from "react";
import {
  ALL_SMART_FOLDER_ID,
  type GroupBy,
  type GroupSortId,
  type LibraryQuery,
  type NormalizedTag,
} from "@mimimilli/shared";
import Breadcrumbs from "../../../shared/ui/Breadcrumbs";
import type { LibraryViewState } from "../../../entities/library/model/libraryViewState";
import {
  useGetLibraryView,
  useLibraryActions,
  useLibraryViewSelect,
} from "../../../entities/library/model/libraryNavigationHooks";
import { LIBRARY_ROOT_LABEL } from "../../../entities/library/rootLabel";
import { getGroupByLabel } from "../../../entities/library/smartFolderDefinitions";
import { useTagPrefixes } from "../../../entities/tag/useTagPrefixes";
import { arrayEqual } from "../../../shared/lib/shallowEqual";
import GroupValuePopover from "./GroupValuePopover";

interface BreadcrumbState {
  breadcrumb: readonly string[];
  query: LibraryQuery;
  selectedTags: NormalizedTag[];
  group: string | null;
  groupBy: GroupBy | null;
  groupSort: GroupSortId | null;
}

/** 検索語を含めない。検索語の入力でパンくずを描き直さない */
function selectBreadcrumbState(state: LibraryViewState): BreadcrumbState | null {
  if (state.foldersStatus !== "ready") return null;
  const { view } = state;
  return {
    breadcrumb: view.breadcrumb,
    query: view.folder.query,
    selectedTags: view.selectedTags,
    group: view.kind === "works" ? view.group : null,
    groupBy: view.kind === "works" ? view.groupBy : null,
    groupSort: view.kind === "works" ? view.groupSort : null,
  };
}

function sameBreadcrumbState(a: BreadcrumbState | null, b: BreadcrumbState | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    arrayEqual(a.breadcrumb, b.breadcrumb) &&
    a.query === b.query &&
    a.selectedTags === b.selectedTags &&
    a.group === b.group &&
    a.groupBy === b.groupBy &&
    a.groupSort === b.groupSort
  );
}

/** 「ライブラリ / スマートフォルダー名（/ 値）」。「ライブラリ」は「すべて」へ、スマートフォルダー名は
 *  グループ分けの値一覧へ戻り、値は兄弟の値のドロップダウンを開く */
export default function LibraryBreadcrumbs() {
  const actions = useLibraryActions();
  const state = useLibraryViewSelect(selectBreadcrumbState, sameBreadcrumbState);
  const getView = useGetLibraryView();
  const { tagPrefixes } = useTagPrefixes();
  const [siblingOpen, setSiblingOpen] = useState(false);
  // 兄弟の値の母集団の検索語は、開くときの値で決める（打鍵のたびにパンくずを描き直さないため購読しない）
  const [siblingQuery, setSiblingQuery] = useState("");
  const triggerId = useId();
  const group = state?.group ?? null;
  const groupBy = state?.groupBy ?? null;
  const groupSort = state?.groupSort ?? null;
  const canOpen = group !== null && groupBy !== null && groupSort !== null;
  if (siblingOpen && !canOpen) setSiblingOpen(false);

  return (
    <>
      <Breadcrumbs
        path={[LIBRARY_ROOT_LABEL, ...(state?.breadcrumb ?? [])]}
        lastSegmentId={triggerId}
        onNavigate={(index) => {
          if (index === 0) actions.openFolder(ALL_SMART_FOLDER_ID);
          else if (index === 1) actions.backToValueList();
          else if (group !== null) {
            setSiblingQuery(getView()?.q ?? "");
            setSiblingOpen((current) => !current);
          }
        }}
      />
      {state && (
        <GroupValuePopover
          placement="below"
          open={canOpen && siblingOpen}
          triggerId={triggerId}
          list={
            groupBy !== null && groupSort !== null
              ? {
                  scope: {
                    query: state.query,
                    tags: state.selectedTags,
                    q: siblingQuery,
                  },
                  groupBy,
                  groupSort,
                  groupByLabel: getGroupByLabel(groupBy, tagPrefixes),
                  selectedValue: group,
                  onSelectValue: actions.selectGroupValue,
                }
              : null
          }
          onClose={() => setSiblingOpen(false)}
        />
      )}
    </>
  );
}

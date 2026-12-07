import { useId, useState } from "react";
import {
  ALL_SMART_FOLDER_ID,
  type GroupBy,
  type GroupSortId,
  type LibraryQuery,
} from "@mimimilli/shared";
import Breadcrumbs from "../../../shared/ui/Breadcrumbs";
import type { LibraryViewState } from "../../../entities/library/model/libraryViewState";
import {
  useLibraryActions,
  useGetLibraryView,
  useLibraryViewSelect,
} from "../../../entities/library/model/libraryNavigationHooks";
import { LIBRARY_ROOT_LABEL } from "../../../entities/library/rootLabel";
import { getGroupByLabel } from "../../../entities/library/smartFolderDefinitions";
import { useTagPrefixes } from "../../../entities/tag/useTagPrefixes";
import { arrayEqual } from "../../../shared/lib/shallowEqual";
import GroupValuePopover from "./GroupValuePopover";

interface BreadcrumbState {
  breadcrumb: readonly string[];
  /** 開いている定義の検索条件 */
  definition: LibraryQuery;
  group: string | null;
  groupBy: GroupBy | null;
  groupSort: GroupSortId | null;
}

/** 今の検索条件（キーワード）を含めない。キーワードの入力でパンくずを描き直さない */
function selectBreadcrumbState(state: LibraryViewState): BreadcrumbState | null {
  if (state.foldersStatus !== "ready") return null;
  const { view } = state;
  return {
    breadcrumb: view.breadcrumb,
    definition: view.folder.query,
    group: view.kind === "works" ? view.group : null,
    groupBy: view.kind === "works" ? view.groupBy : null,
    groupSort: view.kind === "works" ? view.groupSort : null,
  };
}

function sameBreadcrumbState(a: BreadcrumbState | null, b: BreadcrumbState | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    arrayEqual(a.breadcrumb, b.breadcrumb) &&
    a.definition === b.definition &&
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
  const { tagPrefixes } = useTagPrefixes();
  const [siblingOpen, setSiblingOpen] = useState(false);
  // 兄弟の値の母集団は、開くときの今の検索条件で決める（打鍵のたびにパンくずを描き直さないため購読しない）
  const [siblingQuery, setSiblingQuery] = useState<LibraryQuery | null>(null);
  const triggerId = useId();
  const getView = useGetLibraryView();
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
            setSiblingQuery(getView()?.query ?? null);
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
                    query: siblingQuery ?? state.definition,
                    definition: state.definition,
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

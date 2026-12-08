import { ALL_SMART_FOLDER_ID } from "@mimimilli/shared";
import Breadcrumbs from "../../../shared/ui/Breadcrumbs";
import type { LibraryViewState } from "../../../entities/library/model/libraryViewState";
import {
  useLibraryActions,
  useLibraryViewSelect,
} from "../../../entities/library/model/libraryNavigationHooks";
import { LIBRARY_ROOT_LABEL } from "../../../entities/library/rootLabel";
import { arrayEqual } from "../../../shared/lib/shallowEqual";

interface BreadcrumbState {
  breadcrumb: readonly string[];
  /** グループの値の作品一覧か。値は絞り込みのバーの先頭のチップが担い、ここでは押せない文字 */
  hasValue: boolean;
}

/** 今の検索条件（キーワード）を含めない。キーワードの入力でパンくずを描き直さない */
function selectBreadcrumbState(state: LibraryViewState): BreadcrumbState | null {
  if (state.foldersStatus !== "ready") return null;
  const { view } = state;
  return { breadcrumb: view.breadcrumb, hasValue: view.kind === "works" && view.group !== null };
}

function sameBreadcrumbState(a: BreadcrumbState | null, b: BreadcrumbState | null): boolean {
  if (a === null || b === null) return a === b;
  return a.hasValue === b.hasValue && arrayEqual(a.breadcrumb, b.breadcrumb);
}

/** 「ライブラリ / スマートフォルダー名（/ 値）」。「ライブラリ」は「すべて」へ、スマートフォルダー名は
 *  グループ分けの値一覧へ戻る。値は押せない文字 */
export default function LibraryBreadcrumbs() {
  const actions = useLibraryActions();
  const state = useLibraryViewSelect(selectBreadcrumbState, sameBreadcrumbState);
  return (
    <Breadcrumbs
      path={[LIBRARY_ROOT_LABEL, ...(state?.breadcrumb ?? [])]}
      staticLast={state?.hasValue ?? false}
      onNavigate={(index) => {
        if (index === 0) actions.openFolder(ALL_SMART_FOLDER_ID);
        else if (index === 1) actions.backToValueList();
      }}
    />
  );
}

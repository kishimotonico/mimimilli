import { useAtomValue, useSetAtom } from "jotai";
import { useQuery } from "@tanstack/react-query";
import { ALL_SMART_FOLDER_ID } from "@mimimilli/shared";
import Breadcrumbs from "../../../shared/ui/Breadcrumbs";
import { setAppModeAtom } from "../../../entities/navigation/model/appRouteStore";
import { workPageIdAtom } from "../../../entities/work/model/navigationAtoms";
import { workDetailQueryOptions } from "../../../entities/work/workDetailQueryOptions";
import type { LibraryViewState } from "../../../entities/library/model/libraryViewState";
import {
  useLibraryActions,
  useLibraryViewSelect,
} from "../../../entities/library/model/libraryNavigationHooks";
import { arrayEqual } from "../../../shared/lib/shallowEqual";
import { LIBRARY_ROOT_LABEL } from "../../../entities/library/rootLabel";

interface HeldCrumbs {
  breadcrumb: readonly string[];
  hasGroup: boolean;
}

const NO_CRUMBS: HeldCrumbs = { breadcrumb: [], hasGroup: false };

function selectHeldCrumbs(state: LibraryViewState): HeldCrumbs {
  if (state.foldersStatus !== "ready") return NO_CRUMBS;
  const { view } = state;
  return { breadcrumb: view.breadcrumb, hasGroup: view.kind === "works" && view.group !== null };
}

function sameHeldCrumbs(a: HeldCrumbs, b: HeldCrumbs): boolean {
  return a.hasGroup === b.hasGroup && arrayEqual(a.breadcrumb, b.breadcrumb);
}

/** 「ライブラリ / 元のスマートフォルダー名（/ 値） / 作品名」。「ライブラリ」は「すべて」へ、
 *  グループの値があるときのスマートフォルダー名はその値一覧へ、作品名の直前の段は保持している
 *  状態のまま一覧へ戻る。ライブラリ側のパンくずと同じラベルは同じ行き先になる。作品名は末尾のためクリック不可。 */
export default function WorkPageBreadcrumbs() {
  const workId = useAtomValue(workPageIdAtom);
  const setAppMode = useSetAtom(setAppModeAtom);
  const actions = useLibraryActions();
  const held = useLibraryViewSelect(selectHeldCrumbs, sameHeldCrumbs);
  const workQuery = useQuery(workDetailQueryOptions(workId));

  const path = [LIBRARY_ROOT_LABEL, ...held.breadcrumb, workQuery.data?.title ?? ""];

  return (
    <Breadcrumbs
      path={path}
      onNavigate={(index) => {
        if (index === 0) actions.openFolder(ALL_SMART_FOLDER_ID);
        else if (index === 1 && held.hasGroup) actions.backToValueList();
        else if (index < path.length - 1) setAppMode("library");
      }}
    />
  );
}

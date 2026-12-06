import { useAtomValue } from "jotai";
import { useQuery } from "@tanstack/react-query";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";
import { librarySelectedWorkIdAtom } from "../../../entities/library/model/navigationAtoms";
import { workDetailQueryOptions } from "../../../entities/work/workDetailQueryOptions";
import { workSelectionScopeKey } from "../model/folderWorksRequest";
import { useLibrarySelectionCleanup } from "../model/useLibrarySelectionCleanup";
import { useReconcileWorkSelection, useWorkSelectionLifecycle } from "../model/useWorkSelection";

interface LibrarySelectionEffectsProps {
  view: ResolvedLibraryView;
  isNoResultsDueToFilter: boolean;
  /** 今も存在する作品の全件ID。取得できるまで undefined */
  knownIds: readonly string[] | undefined;
}

/** 作品の選択を route・一覧の結果へ合わせる effect の置き場。選択を読むので、結果面の親から切り離して描き直しを閉じ込める */
export default function LibrarySelectionEffects({
  view,
  isNoResultsDueToFilter,
  knownIds,
}: LibrarySelectionEffectsProps) {
  const selectedWorkId = useAtomValue(librarySelectedWorkIdAtom);
  const { error } = useQuery(workDetailQueryOptions(selectedWorkId));
  useWorkSelectionLifecycle(workSelectionScopeKey(view));
  useReconcileWorkSelection(knownIds);
  useLibrarySelectionCleanup({
    selectedWorkId,
    isNoResultsDueToFilter,
    workDetailError: error,
  });
  return null;
}

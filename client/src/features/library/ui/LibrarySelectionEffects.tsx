import { useAtomValue } from "jotai";
import { useQuery } from "@tanstack/react-query";
import { librarySelectedWorkIdAtom } from "../../../entities/library/model/navigationAtoms";
import { workDetailQueryOptions } from "../../../entities/work/workDetailQueryOptions";
import { useLibrarySelectionCleanup } from "../model/useLibrarySelectionCleanup";
import { useReconcileWorkSelection } from "../../../entities/library/model/useWorkSelection";

interface LibrarySelectionEffectsProps {
  isNoResultsDueToFilter: boolean;
  /** 今も存在する作品の全件ID。取得できるまで undefined */
  knownIds: readonly string[] | undefined;
}

/** 作品の選択を route・一覧の結果へ合わせる effect の置き場。選択を読むので、結果面の親から切り離して描き直しを閉じ込める */
export default function LibrarySelectionEffects({
  isNoResultsDueToFilter,
  knownIds,
}: LibrarySelectionEffectsProps) {
  const selectedWorkId = useAtomValue(librarySelectedWorkIdAtom);
  const { error } = useQuery(workDetailQueryOptions(selectedWorkId));
  useReconcileWorkSelection(knownIds);
  useLibrarySelectionCleanup({
    selectedWorkId,
    isNoResultsDueToFilter,
    workDetailError: error,
  });
  return null;
}

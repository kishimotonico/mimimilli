import { useEffect } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { useQuery } from "@tanstack/react-query";
import { dropLibraryWorkSelectionAtom } from "../../../entities/library/model/navigationActions";
import { librarySelectedWorkIdAtom } from "../../../entities/library/model/navigationAtoms";
import { workDetailQueryOptions } from "../../../entities/work/workDetailQueryOptions";
import { useLibrarySelectionCleanup } from "../model/useLibrarySelectionCleanup";
import { useReconcileWorkSelection } from "../../../entities/library/model/useWorkSelection";

interface LibrarySelectionEffectsProps {
  /** 作品の一覧を出しているか。値一覧（グループ分けの前）のときは、保持している選択を外す */
  hasWorksList: boolean;
  isNoResultsDueToFilter: boolean;
  /** 今も存在する作品の全件ID。取得できるまで undefined */
  knownIds: readonly string[] | undefined;
}

/** 作品の選択を route・一覧の結果へ合わせる effect の置き場。選択を読むので、結果面の親から切り離して描き直しを閉じ込める */
export default function LibrarySelectionEffects({
  hasWorksList,
  isNoResultsDueToFilter,
  knownIds,
}: LibrarySelectionEffectsProps) {
  const selectedWorkId = useAtomValue(librarySelectedWorkIdAtom);
  const { error } = useQuery(workDetailQueryOptions(selectedWorkId));
  const dropSelection = useSetAtom(dropLibraryWorkSelectionAtom);
  // スマートフォルダーの定義が別のクライアントでグループ分けに変わると、取り直した結果で値一覧に替わる。
  // 一覧の無い画面に選択を残すと、グループを外したときに戻ってくる
  useEffect(() => {
    if (!hasWorksList) dropSelection();
  }, [hasWorksList, dropSelection]);
  useReconcileWorkSelection(knownIds);
  useLibrarySelectionCleanup({
    selectedWorkId,
    isNoResultsDueToFilter,
    workDetailError: error,
  });
  return null;
}

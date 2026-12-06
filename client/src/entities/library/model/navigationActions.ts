import { atom } from "jotai";
import type { AppRoute } from "../../navigation/model/appRoute";
import {
  appRouteAction,
  appRouteAtom,
  appRouteCorrection,
  appRouteStore,
} from "../../navigation/model/appRouteStore";
import type { WorkSelection } from "../workSelection";
import {
  addLibraryTag,
  clearLibraryTags,
  deselectLibraryWork,
  deselectLibraryWorkIfSelected,
  dropLibraryWorkSelection,
  dropLibraryGroup,
  backToLibraryValueList,
  openLibraryFolder,
  openLibraryGroupValue,
  normalizeLibraryFolder,
  openLibraryTag,
  removeLibraryTag,
  reshuffleLibrarySeed,
  searchLibraryInAll,
  selectLibraryGroupValue,
  selectLibraryWorks,
  setLibraryWorkSelection,
  setLibraryGroupSort,
  setLibrarySearchQuery,
  setLibrarySort,
  settleLibraryFolder,
} from "./libraryRouteTransitions";

export const openLibraryFolderAtom = appRouteAction(openLibraryFolder);
export const openLibraryGroupValueAtom = appRouteAction(openLibraryGroupValue);
export const selectLibraryGroupValueAtom = appRouteAction(selectLibraryGroupValue);
export const openLibraryTagAtom = appRouteAction(openLibraryTag);
export const addLibraryTagAtom = appRouteAction(addLibraryTag);
export const removeLibraryTagAtom = appRouteAction(removeLibraryTag);
export const clearLibraryTagsAtom = appRouteAction(clearLibraryTags);
/** 作品の選択の操作。履歴を積む（未選択→1件）ときだけ画面へ進む操作として層を落とし、
 *  置き換えになる増減・切り替え・解除は補正と同じく層と遷移の向きを動かさない */
export const selectLibraryWorksAtom = appRouteStore.action(
  (current: AppRoute, next: WorkSelection) => {
    const transition = selectLibraryWorks(current, next);
    if (!transition) return null;
    return transition.replace
      ? {
          route: { ...current, library: transition.route.library },
          replace: true,
          keepDirection: true,
        }
      : {
          ...transition,
          route: { ...transition.route, layer: null },
          // 層を閉じる遷移は、層のエントリーを置き換える（appRouteAction と同じ）
          ...(current.layer === null ? {} : { replace: true }),
        };
  },
);
export const setLibrarySortAtom = appRouteAction(setLibrarySort);
export const setLibraryGroupSortAtom = appRouteAction(setLibraryGroupSort);
export const reshuffleLibrarySeedAtom = appRouteAction(reshuffleLibrarySeed);
export const setLibrarySearchQueryAtom = appRouteAction(setLibrarySearchQuery);
export const searchLibraryInAllAtom = appRouteAction(searchLibraryInAll);
export const backToLibraryValueListAtom = appRouteAction(backToLibraryValueList);

const settleTransitionAtom = appRouteAction(settleLibraryFolder);

/** await をはさむ保存・作成のあと、folderId へ移る。始めたときの route（不変のオブジェクト）から動いていなければ
 *  移り、動いていれば何もしない。新規は履歴を積み、上書き（overwrite）は置き換える */
export const settleLibraryFolderAtom = atom(
  null,
  (get, set, started: AppRoute, folderId: string, overwrite?: boolean) => {
    if (get(appRouteAtom) !== started) return;
    set(settleTransitionAtom, folderId, overwrite ?? false);
  },
);
export const normalizeLibraryFolderAtom = appRouteCorrection(normalizeLibraryFolder);
export const dropLibraryGroupAtom = appRouteCorrection(dropLibraryGroup);
/** 選択中の作品が絞り込みから外れた・存在しないときの選択解除 */
export const deselectLibraryWorkAtom = appRouteCorrection(deselectLibraryWork);
/** 登録解除した作品が選択中のときだけ選択を外す */
export const deselectUnregisteredWorkAtom = appRouteCorrection(deselectLibraryWorkIfSelected);
/** 作品の一覧が出ない画面（値一覧）になったとき、保持している作品の選択を外す */
export const dropLibraryWorkSelectionAtom = appRouteCorrection(dropLibraryWorkSelection);
/** 作品の選択の補正（複数選択の増減・存在しない作品の除外）。履歴を積まず置き換え、層は動かさない */
export const correctLibraryWorkSelectionAtom = appRouteCorrection(setLibraryWorkSelection);

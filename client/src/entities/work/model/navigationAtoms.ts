import { atom } from "jotai";
import { appRouteAtom } from "../../navigation/model/appRouteStore";

// 全画面作品ページ（/work/:id）で表示中の作品ID（entities/library の selectedWorkIdAtom とは独立）。
export const workPageIdAtom = atom((get) => {
  const route = get(appRouteAtom);
  return route.mode === "workPage" ? route.workId : null;
});

import type { RouteTransition } from "../../../shared/model/routeStore";
import type { AppRoute } from "../../navigation/model/appRoute";
import { appRouteAction } from "../../navigation/model/appRouteStore";

/** 作品ページ（/work/:id）へ遷移する。すでにその作品ページにいれば何もしない */
export function openWorkPage(route: AppRoute, workId: string): RouteTransition<AppRoute> | null {
  if (route.mode === "workPage" && route.workId === workId) return null;
  return {
    route: {
      mode: "workPage",
      workId,
      library: route.library,
      files: route.files,
      layer: route.layer,
    },
  };
}

export const openWorkPageAtom = appRouteAction(openWorkPage);

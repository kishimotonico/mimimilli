import { atom } from "jotai";
import type { RouteTransition } from "../../../shared/model/routeStore";
import type { AppRoute } from "../../navigation/model/appRoute";
import { appRouteAction, appRouteAtom } from "../../navigation/model/appRouteStore";

/** プレイリストの画面（/playlist/:id）へ遷移する。すでにそこにいれば何もしない */
export function openPlaylist(
  route: AppRoute,
  playlistId: string,
): RouteTransition<AppRoute> | null {
  if (route.mode === "playlist" && route.playlistId === playlistId) return null;
  return {
    route: {
      mode: "playlist",
      playlistId,
      library: route.library,
      files: route.files,
      layer: route.layer,
    },
  };
}

export const openPlaylistAtom = appRouteAction(openPlaylist);

/** 表示中のプレイリストの ID */
export const playlistPageIdAtom = atom((get) => {
  const route = get(appRouteAtom);
  return route.mode === "playlist" ? route.playlistId : null;
});

import { atom } from "jotai";
import { selectAtom } from "jotai/utils";
import { shallowEqual } from "../../../shared/lib/shallowEqual";
import type { LibraryRoute } from "../../navigation/model/appRoute";
import { appRouteAtom } from "../../navigation/model/appRouteStore";
import type { LibraryViewRoute } from "../resolveLibraryView";

export const libraryRouteAtom = atom((get) => get(appRouteAtom).library);

export const librarySelectedWorkIdAtom = atom((get) => get(libraryRouteAtom).selectedWorkId);
export const libraryWorkSelectionAtom = atom((get) => get(libraryRouteAtom).workSelection);
export const libraryFolderIdAtom = atom((get) => get(libraryRouteAtom).folderId);
export const libraryGroupAtom = atom((get) => get(libraryRouteAtom).group);

function toLibraryViewRoute(route: LibraryRoute): LibraryViewRoute {
  const { folderId, group, selectedTags, q, sort, carriedSort, groupSort, seed } = route;
  return { folderId, group, selectedTags, q, sort, carriedSort, groupSort, seed };
}

/** 一覧の見え方を決める項目。作品を選んだだけでは新しい値にならない */
export const libraryViewRouteAtom = selectAtom(libraryRouteAtom, toLibraryViewRoute, (a, b) =>
  shallowEqual(a, b),
);

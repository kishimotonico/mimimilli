import { atom } from "jotai";
import {
  workspacePath,
  type WorkPlacementKind,
  type WorkspacePath,
  type WorkStatus,
} from "@mimimilli/shared";
import type { RouteTransition } from "../../../shared/model/routeStore";
import type { AppRoute } from "../../navigation/model/appRoute";
import { appRouteAction, appRouteAtom } from "../../navigation/model/appRouteStore";

/** カレントディレクトリのルート相対 segments（[] = ルート） */
export const filesRelPathAtom = atom((get) => get(appRouteAtom).files.relPath);

/** 選択中エントリ（ファイル or dir）の WorkspacePath。プレビュー対象 */
export const filesSelectedPathAtom = atom<WorkspacePath | null>((get) => {
  const { selectedRelPath } = get(appRouteAtom).files;
  return selectedRelPath ? workspacePath(selectedRelPath.join("/")) : null;
});

export function toSelectedRelPath(path: string | null): string[] | null {
  return path ? path.split("/") : null;
}

export interface OpenPathInFilesArgs {
  /** ライブラリルートからの相対パス */
  path: WorkspacePath;
}

/** root 相対パスをFilesモードで開き、当該エントリを選択する（スキャンの要対応の「Filesで開く」導線）。 */
export function openPathInFiles(
  route: AppRoute,
  { path }: OpenPathInFilesArgs,
): RouteTransition<AppRoute> {
  const segments = path.split("/").filter(Boolean);
  return {
    route: {
      mode: "files",
      library: route.library,
      layer: route.layer,
      files: { relPath: segments.slice(0, -1), selectedRelPath: toSelectedRelPath(path) },
    },
  };
}

export const openPathInFilesAtom = appRouteAction(openPathInFiles);

export interface OpenWorkInFilesArgs {
  /** 作品フォルダー（単一ファイルの作品は音声ファイル）のルート相対パス */
  relativePath: WorkspacePath;
  status: WorkStatus;
  placementKind: WorkPlacementKind;
}

/** 作品の「ファイルで開く」。作品フォルダー自身をカレントにして中身を開く。
 *  開ける中身が無い作品（フォルダーが無い missing、単一ファイルの作品）は、親フォルダーで作品の場所を選んだ状態にする */
export function openWorkInFiles(
  route: AppRoute,
  args: OpenWorkInFilesArgs,
): RouteTransition<AppRoute> {
  const segments = args.relativePath.split("/").filter(Boolean);
  const selectInParent = args.status === "missing" || args.placementKind === "audio-file";
  return {
    route: {
      mode: "files",
      library: route.library,
      layer: route.layer,
      files: {
        relPath: selectInParent ? segments.slice(0, -1) : segments,
        selectedRelPath: selectInParent ? toSelectedRelPath(args.relativePath) : null,
      },
    },
  };
}

export const openWorkInFilesAtom = appRouteAction(openWorkInFiles);

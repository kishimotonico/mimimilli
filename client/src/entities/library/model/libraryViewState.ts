// route とスマートフォルダー一覧を resolveLibraryView で突き合わせた、画面が読む状態（ADR-0041）。

import type { SmartFolder } from "@mimimilli/shared";
import { ApiRequestError } from "../../../shared/api/http";
import {
  resolveLibraryView,
  type LibraryViewRoute,
  type ResolvedLibraryView,
} from "../resolveLibraryView";

/** スマートフォルダー一覧の取得状況 */
export type LibraryFoldersState =
  | { status: "ready"; folders: SmartFolder[] }
  | { status: "pending" }
  | { status: "error"; message: string | null };

/** スマートフォルダー一覧が揃っていて、route を突き合わせた view がある */
export interface ReadyLibraryViewState {
  foldersStatus: "ready";
  folders: SmartFolder[];
  view: ResolvedLibraryView;
}

/** 一覧を取得中・取得失敗。「まだ分からない」ので view は作らない */
export interface UnavailableLibraryViewState {
  foldersStatus: "pending" | "error";
  /** 取得失敗のときのサーバーの文言 */
  foldersError: string | null;
}

export type LibraryViewState = ReadyLibraryViewState | UnavailableLibraryViewState;

/** 一覧の取得結果。取得済みの一覧があれば、再取得の失敗（サーバーの応答以外）では一覧を保つ */
export function toLibraryFoldersState(
  folders: SmartFolder[] | undefined,
  isError: boolean,
  error: unknown,
): LibraryFoldersState {
  if (isError && (!folders || error instanceof ApiRequestError)) {
    return { status: "error", message: error instanceof ApiRequestError ? error.message : null };
  }
  return folders ? { status: "ready", folders } : { status: "pending" };
}

export function toLibraryViewState(
  route: LibraryViewRoute,
  folders: LibraryFoldersState,
): LibraryViewState {
  if (folders.status === "ready") {
    return {
      foldersStatus: "ready",
      folders: folders.folders,
      view: resolveLibraryView(route, folders.folders),
    };
  }
  return {
    foldersStatus: folders.status,
    foldersError: folders.status === "error" ? folders.message : null,
  };
}

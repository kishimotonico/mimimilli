import { vi } from "vitest";
import type { SmartFolder } from "@mimimilli/shared";
import { createInitialAppRoute } from "../../../src/entities/navigation/model/appRoute";
import type { LibraryRoute } from "../../../src/entities/navigation/model/appRoute";
import {
  resolveLibraryView,
  type ResolvedLibraryView,
} from "../../../src/entities/library/resolveLibraryView";
import type { ReadyLibraryViewState } from "../../../src/entities/library/model/libraryViewState";
import type { LibraryActions } from "../../../src/entities/library/model/libraryNavigationHooks";
import { defaultSmartFolders } from "../../helpers/smartFolders";

/** 一覧の部品が受け取る解決済みのview。デフォルトは「すべて」・未選択。 */
export function buildWorksView(
  libraryPatch: Partial<LibraryRoute> = {},
  folders: SmartFolder[] = defaultSmartFolders(),
): ResolvedLibraryView {
  return resolveLibraryView({ ...createInitialAppRoute().library, ...libraryPatch }, folders);
}

/** 一覧が揃っている状態。デフォルトは「すべて」・未選択。 */
export function buildReadyState(
  libraryPatch: Partial<LibraryRoute> = {},
  folders: SmartFolder[] = defaultSmartFolders(),
): ReadyLibraryViewState {
  return { foldersStatus: "ready", folders, view: buildWorksView(libraryPatch, folders) };
}

/** 呼び出しを検証できる操作のスタブ */
export function buildNavActions(): LibraryActions {
  return {
    openFolder: vi.fn(),
    openGroupValue: vi.fn(),
    selectGroupValue: vi.fn(),
    removeChip: vi.fn(),
    placeTag: vi.fn(),
    replaceTag: vi.fn(),
    clickTag: vi.fn(),
    editField: vi.fn(() => ({ ok: true as const, changed: false })),
    applyQuery: vi.fn(() => ({ ok: true as const, changed: false })),
    openTagTerm: vi.fn(),
    narrowByKeyword: vi.fn(() => ({ ok: true as const })),
    resetQuery: vi.fn(),
    restoreField: vi.fn(),
    searchInAll: vi.fn(),
    setSort: vi.fn(),
    setGroupSort: vi.fn(),
    backToValueList: vi.fn(),
    refetchFolders: vi.fn(),
  };
}

import { vi } from "vitest";
import type { SmartFolder } from "@mimimilli/shared";
import { createInitialAppRoute } from "../../../src/entities/navigation/model/appRoute";
import type { LibraryRoute } from "../../../src/entities/navigation/model/appRoute";
import {
  resolveLibraryView,
  type ResolvedLibraryView,
} from "../../../src/entities/library/resolveLibraryView";
import type {
  LibraryViewActions,
  ReadyLibraryNavigation,
  ReadyLibraryViewState,
} from "../../../src/features/library/model/useLibraryNavigation";
import { defaultSmartFolders } from "../../helpers/smartFolders";

/** 一覧の部品が受け取る解決済みのview。デフォルトは「すべて」・未選択。 */
export function buildWorksView(
  libraryPatch: Partial<LibraryRoute> = {},
  folders: SmartFolder[] = defaultSmartFolders(),
): ResolvedLibraryView {
  return resolveLibraryView({ ...createInitialAppRoute().library, ...libraryPatch }, folders);
}

/** LibraryNavigationを丸ごと持つ部品用のテスト用スタブ。デフォルトは「すべて」・未選択。 */
export function buildNav(
  overrides: Partial<ReadyLibraryViewState & LibraryViewActions> & {
    library?: Partial<LibraryRoute>;
    folders?: SmartFolder[];
  } = {},
): ReadyLibraryNavigation {
  const { library: libraryPatch, folders: foldersOverride, ...rest } = overrides;
  const folders = foldersOverride ?? defaultSmartFolders();
  const library: LibraryRoute = { ...createInitialAppRoute().library, ...libraryPatch };
  const view = resolveLibraryView(library, folders);
  return {
    foldersStatus: "ready",
    refetchFolders: vi.fn(),
    folders,
    view,
    selectedWorkId: library.selectedWorkId,
    isPending: false,
    openFolder: vi.fn(),
    openGroupValue: vi.fn(),
    selectGroupValue: vi.fn(),
    removeTag: vi.fn(),
    addTag: vi.fn(),
    clickTag: vi.fn(),
    clearTags: vi.fn(),
    searchInAll: vi.fn(),
    setSearchQuery: vi.fn(),
    selectWork: vi.fn(),
    setSort: vi.fn(),
    setGroupSort: vi.fn(),
    backToValueList: vi.fn(),
    ...rest,
  };
}

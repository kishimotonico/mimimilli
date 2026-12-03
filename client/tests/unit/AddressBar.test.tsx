// list/grid の決定は libraryViewModeAtom のみに依存する（ADR-0012 §3・§5）。
// 作品一覧（works）・値一覧（value-list）のどちらも同じ viewMode に従うため、
// 表示の種類に関わらずボタンの active 状態は viewMode と一致する。

import { expectTooltip } from "../helpers/tooltip";
import TooltipHost from "../../src/shared/ui/tooltip/TooltipHost";
import { createElement } from "react";
import { render, screen, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, afterEach, vi } from "vitest";
import AddressBar from "../../src/app/ui/AddressBar";
import { LibraryNavigationProvider } from "../../src/features/library/ui/LibraryNavigationProvider";
import { libraryViewModeAtom } from "../../src/features/library/model/atoms";
import { SETTINGS_QUERY_KEYS } from "../../src/entities/settings/queryKeys";
import { defaultSmartFolders, seedSmartFolders } from "../helpers/smartFolders";
import { mockApi } from "../helpers/api";
import { buildSettings } from "../helpers/builders";
import { seedAppMode, seedLibraryRoute, seedFilesRoute } from "../helpers/route";

afterEach(cleanup);

function renderAddressBar(options?: {
  mode?: "library" | "files";
  folderId?: string;
  libraryViewMode?: "list" | "grid";
  rootFolder?: string;
  filesRelPath?: string[];
}) {
  const settings = buildSettings({ rootFolder: options?.rootFolder ?? "/library" });
  mockApi({
    "GET /api/settings": settings,
    "GET /api/smart-folders": defaultSmartFolders(),
    "GET /api/tag-prefixes": [],
  });
  const store = createStore();
  seedAppMode(store, options?.mode ?? "library");
  seedLibraryRoute(store, { folderId: options?.folderId ?? "all" });
  store.set(libraryViewModeAtom, options?.libraryViewMode ?? "list");
  if (options?.filesRelPath) seedFilesRoute(store, { relPath: options.filesRelPath });

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(SETTINGS_QUERY_KEYS.all(), settings);
  seedSmartFolders(queryClient);

  render(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(
        JotaiProvider,
        { store },
        createElement(
          LibraryNavigationProvider,
          null,
          createElement(TooltipHost, null, createElement(AddressBar)),
        ),
      ),
    ),
  );

  return { store };
}

describe("AddressBar のビュー切替ボタン", () => {
  it("作品一覧を表示するときはリスト/グリッドが選好どおり active になる", () => {
    renderAddressBar({ folderId: "all", libraryViewMode: "list" });

    expect(screen.getByLabelText("リスト")).toBeEnabled();
    expect(screen.getByLabelText("リスト")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("グリッド")).toHaveAttribute("aria-pressed", "false");

    cleanup();
    renderAddressBar({ folderId: "all", libraryViewMode: "grid" });
    expect(screen.getByLabelText("グリッド")).toHaveAttribute("aria-pressed", "true");
  });

  it("グループ分け（値一覧）でも viewMode=grid ならグリッドボタンが active になる", () => {
    renderAddressBar({ folderId: "by-circle", libraryViewMode: "grid" });

    expect(screen.getByLabelText("グリッド")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("リスト")).toHaveAttribute("aria-pressed", "false");
  });

  it("ファイルモードではリスト/グリッドに理由のツールチップが出る", async () => {
    renderAddressBar({ mode: "files" });

    await expectTooltip(screen.getByLabelText("リスト"), "ファイルモードはカラム表示のみ");
    await expectTooltip(screen.getByLabelText("グリッド"), "ファイルモードはカラム表示のみ");
  });

  it("「その他」ボタンは未実装のため disabled で理由のツールチップが出る", async () => {
    renderAddressBar();

    expect(screen.getByLabelText("その他")).toBeDisabled();
    await expectTooltip(screen.getByLabelText("その他"), "近日実装");
  });

  it("ファイルモードでは「その他」ボタンが有効になり、現在地の絶対パスをコピーできる", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    renderAddressBar({
      mode: "files",
      rootFolder: "/library",
      filesRelPath: ["dlsite", "夜想曲スタジオ"],
    });

    const menuButton = screen.getByLabelText("その他");
    expect(menuButton).toBeEnabled();

    await userEvent.click(menuButton);
    const menu = screen.getByRole("menu");
    await userEvent.click(within(menu).getByRole("menuitem", { name: "絶対パスをコピー" }));

    expect(writeText).toHaveBeenCalledWith("/library/dlsite/夜想曲スタジオ");
  });
});

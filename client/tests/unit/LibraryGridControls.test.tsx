import { describe, expect, it, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider, createStore } from "jotai";
import LibraryGridControls from "../../src/features/library/ui/LibraryGridControls";
import { libraryViewModeAtom } from "../../src/features/library/model/atoms";
import {
  workGridLayoutModeAtom,
  workTileSizeAtom,
} from "../../src/widgets/work-list/model/workGridAtoms";
import { QueryClientProvider } from "@tanstack/react-query";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import { seedSmartFolders } from "../helpers/smartFolders";
import { seedLibraryRoute } from "../helpers/route";
import { createTestQueryClient } from "../helpers/render";

afterEach(cleanup);

function renderControls(store: ReturnType<typeof createStore>) {
  const queryClient = createTestQueryClient();
  seedSmartFolders(queryClient);
  return render(
    <QueryClientProvider client={queryClient}>
      <Provider store={store}>
        <LibraryNavigationProvider>
          <LibraryGridControls />
        </LibraryNavigationProvider>
      </Provider>
    </QueryClientProvider>,
  );
}

describe("LibraryGridControls", () => {
  it("グリッドモードかつ作品グリッドが描画可能な表示では敷き詰め形式トグルが有効", () => {
    const store = createStore();
    store.set(libraryViewModeAtom, "grid");
    seedLibraryRoute(store, { folderId: "all" });
    renderControls(store);

    expect(screen.getByLabelText("カバーを1対1に切り抜き、等幅で並べる")).toBeEnabled();
    expect(screen.getByLabelText("カバーの縦横比を保ち、行の右端を揃えて並べる")).toBeEnabled();
  });

  it("敷き詰め形式トグルのクリックで workGridLayoutModeAtom を切り替える", async () => {
    const store = createStore();
    store.set(libraryViewModeAtom, "grid");
    seedLibraryRoute(store, { folderId: "all" });
    renderControls(store);

    await userEvent.click(screen.getByLabelText("カバーの縦横比を保ち、行の右端を揃えて並べる"));

    expect(store.get(workGridLayoutModeAtom)).toBe("justified");
  });

  it("値一覧表示中（作品グリッドが描画されない グループ分け）ではトグルが disabled になる", () => {
    const store = createStore();
    store.set(libraryViewModeAtom, "grid");
    seedLibraryRoute(store, { folderId: "by-circle" });
    renderControls(store);

    expect(screen.getByLabelText("カバーを1対1に切り抜き、等幅で並べる")).toBeDisabled();
  });

  it("リストモードではトグルが disabled になる", () => {
    const store = createStore();
    store.set(libraryViewModeAtom, "list");
    seedLibraryRoute(store, { folderId: "all" });
    renderControls(store);

    expect(screen.getByLabelText("カバーを1対1に切り抜き、等幅で並べる")).toBeDisabled();
  });

  it("サイズのスライダーはキーで8刻みに動く", async () => {
    const store = createStore();
    store.set(libraryViewModeAtom, "grid");
    store.set(workTileSizeAtom, 160);
    seedLibraryRoute(store, { folderId: "all" });
    renderControls(store);

    screen.getByRole("slider", { name: "グリッドのサイズ" }).focus();
    await userEvent.keyboard("{ArrowRight}");

    expect(store.get(workTileSizeAtom)).toBe(168);
  });

  it("サイズのスライダーは Shift+矢印で現在値から40動き、最小・最大でとまる", async () => {
    const store = createStore();
    store.set(libraryViewModeAtom, "grid");
    store.set(workTileSizeAtom, 176);
    seedLibraryRoute(store, { folderId: "all" });
    renderControls(store);

    screen.getByRole("slider", { name: "グリッドのサイズ" }).focus();
    await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");
    expect(store.get(workTileSizeAtom)).toBe(216);
    await userEvent.keyboard("{PageDown}{PageDown}");
    expect(store.get(workTileSizeAtom)).toBe(136);
    await userEvent.keyboard(
      "{Shift>}{ArrowLeft}{/Shift}{Shift>}{ArrowLeft}{/Shift}{Shift>}{ArrowLeft}{/Shift}",
    );
    expect(store.get(workTileSizeAtom)).toBe(72);
  });

  it("リスト表示ではサイズのスライダーを操作できない", async () => {
    const store = createStore();
    store.set(libraryViewModeAtom, "list");
    store.set(workTileSizeAtom, 160);
    seedLibraryRoute(store, { folderId: "all" });
    renderControls(store);

    const slider = screen.getByRole("slider", { name: "グリッドのサイズ", hidden: true });
    slider.focus();
    await userEvent.keyboard("{ArrowRight}");

    expect(slider).toHaveAttribute("aria-disabled", "true");
    expect(store.get(workTileSizeAtom)).toBe(160);
  });
});

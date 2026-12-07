// Ctrl+K（⌘K）と「検索」ボタンでパレットを開く条件（ADR-0049）。
import { createElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import TopBar from "../../src/app/ui/TopBar";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import { activeModalAtom } from "../../src/shared/model/activeModalAtom";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { SCAN_QUERY_KEYS } from "../../src/features/scan/api";
import { buildScanDiagnostics, buildScanRecord } from "../helpers/builders";
import { mockApi } from "../helpers/api";
import { seedAppMode } from "../helpers/route";
import { seedSmartFolders } from "../helpers/smartFolders";
import { createTestQueryClient } from "../helpers/render";

afterEach(cleanup);

type Mode = Parameters<typeof seedAppMode>[1];

function renderTopBar(mode: Mode = "library") {
  mockApi({ "GET /api/tag-prefixes": [] });
  const store = createStore();
  seedAppMode(store, mode);
  const queryClient = createTestQueryClient({ staleTime: Number.POSITIVE_INFINITY });
  seedSmartFolders(queryClient);
  queryClient.setQueryData(SCAN_QUERY_KEYS.candidates(), { scanCompleted: true, candidates: [] });
  queryClient.setQueryData(SCAN_QUERY_KEYS.last(), buildScanRecord());
  queryClient.setQueryData(SCAN_QUERY_KEYS.diagnostics(), buildScanDiagnostics());
  queryClient.setQueryData(WORK_QUERY_KEYS.scanNewCount(), 0);
  render(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(
        JotaiProvider,
        { store },
        createElement(LibraryNavigationProvider, null, createElement(TopBar)),
      ),
    ),
  );
  return store;
}

const isOpen = (store: ReturnType<typeof createStore>) =>
  store.get(activeModalAtom)?.kind === "palette";
const pressK = (target: Element | Window = window, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(target, { key: "k", ctrlKey: true, ...init });

describe("パレットを開く", () => {
  it("「検索」ボタン（Ctrl K の印つき）で開く。ライブラリ・作品ページ・ファイルのどれにも出る", () => {
    for (const mode of ["library", { workPage: "work-1" }, "files"] as const) {
      const store = renderTopBar(mode);
      const button = screen.getByRole("button", { name: /検索/ });
      expect(button).toHaveTextContent(/Ctrl K|⌘ K/);

      fireEvent.click(button);

      expect(isOpen(store)).toBe(true);
      cleanup();
    }
  });

  it("Ctrl+K・⌘K で、ライブラリ・作品ページ・ファイルのどこでも開く", () => {
    for (const mode of ["library", { workPage: "work-1" }, "files"] as const) {
      for (const init of [{ ctrlKey: true }, { metaKey: true, ctrlKey: false }]) {
        const store = renderTopBar(mode);
        pressK(window, init);
        expect(isOpen(store)).toBe(true);
        cleanup();
      }
    }
  });

  it("Alt・Shift を伴うときは開かない", () => {
    const store = renderTopBar();
    pressK(window, { altKey: true });
    pressK(window, { shiftKey: true });
    expect(isOpen(store)).toBe(false);
  });

  it("ほかの入力の中では横取りしない。`data-search-shortcut-scope` の中の入力では開く", () => {
    const store = renderTopBar();
    const other = document.createElement("input");
    document.body.appendChild(other);
    other.focus();
    pressK(other);
    expect(isOpen(store)).toBe(false);

    const scope = document.createElement("div");
    scope.setAttribute("data-search-shortcut-scope", "");
    const inside = document.createElement("input");
    scope.appendChild(inside);
    document.body.append(scope);
    inside.focus();
    pressK(inside);
    expect(isOpen(store)).toBe(true);

    other.remove();
    scope.remove();
  });

  it("ダイアログがある間（退出中を含む）は開かない", () => {
    const store = renderTopBar();
    const dialog = document.createElement("div");
    dialog.setAttribute("data-scope", "dialog");
    dialog.setAttribute("data-part", "content");
    document.body.appendChild(dialog);

    pressK();
    expect(isOpen(store)).toBe(false);

    dialog.remove();
    pressK();
    expect(isOpen(store)).toBe(true);
  });

  it("層が開いていても、フォーカスが入力でなければ開く（層は DialogLayer が閉じる）。層の中の入力にフォーカスがあれば開かない", () => {
    const store = renderTopBar();
    const popover = document.createElement("div");
    popover.setAttribute("data-scope", "popover");
    popover.setAttribute("data-part", "content");
    popover.setAttribute("data-state", "open");
    const button = document.createElement("button");
    const field = document.createElement("input");
    popover.append(button, field);
    document.body.appendChild(popover);

    field.focus();
    pressK(field);
    expect(isOpen(store)).toBe(false);

    button.focus();
    pressK(button);
    expect(isOpen(store)).toBe(true);

    popover.remove();
  });
});

// 検索入力の IME composition 対応とクリア動作の検証。

import { act, createElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { formatKeyword } from "@mimimilli/shared";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openLibraryFolderAtom } from "../../src/entities/library/model/navigationActions";
import TopBar from "../../src/app/ui/TopBar";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { appModeAtom, appRouteStore } from "../../src/entities/navigation/model/appRouteStore";
import type { AppRoute } from "../../src/entities/navigation/model/appRoute";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { SCAN_QUERY_KEYS } from "../../src/features/scan/api";
import { buildScanDiagnostics, buildScanRecord } from "../helpers/builders";
import { mockApi } from "../helpers/api";
import { seedAppMode, seedLibraryRoute } from "../helpers/route";
import { seedSmartFolders } from "../helpers/smartFolders";
import { queryOf, tagsQuery } from "../helpers/queries";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import { createTestQueryClient } from "../helpers/render";

const PLACEHOLDER = /ライブラリを検索/;

/** route のキーワード（打った文字列に直したもの） */
const keywordOf = (store: ReturnType<typeof createStore>) =>
  formatKeyword(store.get(libraryRouteAtom).query?.keyword ?? []);

/** 打鍵から route へ書くまでの間隔（250ms）を進める */
const settleTyping = () => act(() => vi.advanceTimersByTime(250));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function renderTopBar(initialQuery = "") {
  const store = createStore();
  seedAppMode(store, "library");
  seedLibraryRoute(store, { query: initialQuery === "" ? null : queryOf({ q: initialQuery }) });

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

describe("TopBar の検索入力", () => {
  it("通常入力は即時表示され、間引いたあとで route のキーワードへ反映される", () => {
    const store = renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER);

    fireEvent.change(input, { target: { value: "asm" } });
    fireEvent.change(input, { target: { value: "asmr" } });
    expect(input).toHaveValue("asmr");
    expect(keywordOf(store)).toBe("");

    settleTyping();
    expect(keywordOf(store)).toBe("asmr");
    expect(input).toHaveValue("asmr");
  });

  it("語を消して続けて打っても、入力中の空白が消えない", () => {
    const store = renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER);

    fireEvent.change(input, { target: { value: "藤田 茜" } });
    fireEvent.change(input, { target: { value: "藤田 " } });
    settleTyping();
    expect(input).toHaveValue("藤田 ");
    expect(keywordOf(store)).toBe("藤田");
    fireEvent.change(input, { target: { value: "藤田 葵" } });
    expect(input).toHaveValue("藤田 葵");
  });

  it("IME composition 中は route へ書かず表示だけ更新し、確定したらすぐ反映する", () => {
    const store = renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER);

    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: "あ" } });
    fireEvent.change(input, { target: { value: "あい" } });
    settleTyping();
    expect(keywordOf(store)).toBe("");
    expect(input).toHaveValue("あい");

    fireEvent.compositionEnd(input);
    expect(keywordOf(store)).toBe("あい");
  });

  it("語は空白で分け、引用符で囲むと1語になる（route には語の並びで持つ）", () => {
    const store = renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER);

    fireEvent.change(input, { target: { value: '"耳かき 雨" -風' } });
    settleTyping();

    expect(store.get(libraryRouteAtom).query?.keyword).toEqual([
      { text: "耳かき 雨", exclude: false },
      { text: "風", exclude: true },
    ]);
  });

  it("組めない語の並び（11語）は route へ書かず、欄に理由を出す。語を減らすと消える", () => {
    const store = renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    const words = Array.from({ length: 11 }, (_, i) => `w${i}`).join(" ");

    fireEvent.change(input, { target: { value: words } });
    settleTyping();

    expect(store.get(libraryRouteAtom).query).toBeNull();
    expect(input).toHaveValue(words);
    expect(screen.getByRole("alert")).toHaveTextContent("語は10個までです");

    fireEvent.change(input, { target: { value: "w0 w1" } });
    settleTyping();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(keywordOf(store)).toBe("w0 w1");
  });

  it("クリアボタンで表示・atom ともに即時空になる", () => {
    const store = renderTopBar("asmr");
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    expect(input).toHaveValue("asmr");

    fireEvent.click(screen.getByRole("button", { name: "検索をクリア" }));
    expect(store.get(libraryRouteAtom).query).toBeNull();
    expect(input).toHaveValue("");
  });

  it("route のキーワードが外から変わったとき、打っていた下書きを捨てて表示が追従する", () => {
    const store = renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    fireEvent.change(input, { target: { value: "下書き" } });

    act(() => {
      seedLibraryRoute(store, { query: queryOf({ q: "復元された語" }) });
    });
    expect(input).toHaveValue("復元された語");
    settleTyping();
    expect(keywordOf(store)).toBe("復元された語");
  });

  it("書く前（間引きの間）にスマートフォルダーを移ると、下書きは捨てて、移った先に書かない", () => {
    const store = renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER);

    fireEvent.change(input, { target: { value: "藤田" } });
    act(() => {
      seedLibraryRoute(store, { folderId: "fav", query: null });
    });
    settleTyping();

    expect(input).toHaveValue("");
    expect(store.get(libraryRouteAtom)).toMatchObject({ folderId: "fav", query: null });
  });

  it("重なる語・読みが同じ語を打っても、route が畳んだだけでは下書きを捨てない", () => {
    const store = renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER);

    fireEvent.change(input, { target: { value: "雨 雨" } });
    settleTyping();

    expect(keywordOf(store)).toBe("雨");
    expect(input).toHaveValue("雨 雨");
    fireEvent.change(input, { target: { value: "雨 雨音" } });
    expect(input).toHaveValue("雨 雨音");
    settleTyping();
    expect(keywordOf(store)).toBe("雨 雨音");
  });

  it("スマートフォルダーを移った直後（描画が追いつく前）に打った下書きは、移った先に書かれる", () => {
    const store = renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER);

    // route は移ったが、React の描画はまだ追いついていない間に打つ
    store.set(openLibraryFolderAtom, "fav");
    fireEvent.change(input, { target: { value: "霧島" } });
    settleTyping();

    expect(store.get(libraryRouteAtom).folderId).toBe("fav");
    expect(keywordOf(store)).toBe("霧島");
    expect(input).toHaveValue("霧島");
  });

  it("履歴からの適用（戻る・進む）では、打っていた下書きを捨てる。同じフォルダーの中でも、別のフォルダーへ戻っても、書かない", () => {
    const store = renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    const fromHistory = (apply: (route: AppRoute) => AppRoute, direction: "back" | "forward") =>
      act(() => store.set(appRouteStore.sync.applyFromHistoryAtom, apply, direction));

    fireEvent.change(input, { target: { value: "藤田" } });
    fromHistory((route) => route, "back");
    expect(input).toHaveValue("");
    settleTyping();
    expect(store.get(libraryRouteAtom).query).toBeNull();

    fireEvent.change(input, { target: { value: "霧島" } });
    fromHistory((route) => ({ ...route, library: { ...route.library, folderId: "fav" } }), "back");
    settleTyping();
    expect(store.get(libraryRouteAtom)).toMatchObject({ folderId: "fav", query: null });
    expect(input).toHaveValue("");
  });

  it("自分で書いた値が route に反映されても、打っている下書きは消えない", () => {
    const store = renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER);

    fireEvent.change(input, { target: { value: "藤田  " } });
    settleTyping();

    expect(keywordOf(store)).toBe("藤田");
    expect(input).toHaveValue("藤田  ");
  });

  it("⌘K で検索ボックスへフォーカスする", () => {
    renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER) as HTMLInputElement;
    input.blur();
    expect(document.activeElement).not.toBe(input);

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(document.activeElement).toBe(input);
  });

  it("ダイアログがある間（退出中を含む）の⌘Kは検索ボックスへ移さない", () => {
    renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER) as HTMLInputElement;
    input.blur();
    const dialog = document.createElement("div");
    dialog.setAttribute("data-scope", "dialog");
    dialog.setAttribute("data-part", "content");
    document.body.appendChild(dialog);

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(document.activeElement).not.toBe(input);

    dialog.remove();
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(document.activeElement).toBe(input);
  });

  it("他のテキスト入力にフォーカス中の⌘Kは横取りしない", () => {
    renderTopBar("");
    const other = document.createElement("input");
    document.body.appendChild(other);
    other.focus();

    fireEvent.keyDown(other, { key: "k", ctrlKey: true });
    expect(document.activeElement).toBe(other);

    document.body.removeChild(other);
  });

  it("値がある状態のEscapeはクリアだけ行いフォーカスは検索欄に残る", () => {
    const store = renderTopBar("asmr");
    const input = screen.getByPlaceholderText(PLACEHOLDER) as HTMLInputElement;
    input.focus();

    fireEvent.keyDown(input, { key: "Escape" });
    expect(input).toHaveValue("");
    expect(store.get(libraryRouteAtom).query).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it("空の状態のEscapeはblurして直前のフォーカス先へ戻す", () => {
    renderTopBar("");
    const input = screen.getByPlaceholderText(PLACEHOLDER) as HTMLInputElement;
    const trigger = document.createElement("button");
    document.body.appendChild(trigger);
    trigger.focus();

    fireEvent.focus(input, { relatedTarget: trigger });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(document.activeElement).toBe(trigger);

    document.body.removeChild(trigger);
  });

  it("IME変換中のEscapeは無視する", () => {
    const store = renderTopBar("asmr");
    const input = screen.getByPlaceholderText(PLACEHOLDER) as HTMLInputElement;

    fireEvent.compositionStart(input);
    fireEvent.keyDown(input, { key: "Escape", isComposing: true });
    expect(input).toHaveValue("asmr");
    expect(keywordOf(store)).toBe("asmr");
  });

  it("作品ページでも検索欄が使える", () => {
    const store = createStore();
    seedAppMode(store, { workPage: "RJ501012" });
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
    expect(screen.getByPlaceholderText(PLACEHOLDER)).toBeInTheDocument();
  });

  it("作品ページでEnterを確定するとライブラリへ移り、直前の選択作品はプレビューに残す（意図した挙動）", () => {
    const store = createStore();
    seedAppMode(store, { workPage: "RJ501012" });
    // 作品ページを開く前にライブラリ側で選択していた作品。検索確定はプレビュー文脈を
    // 壊さない設計とし、クリアしない（クリアしてもプレビューが空になるだけで得るものがない）。
    seedLibraryRoute(store, { selectedWorkId: "RJ501011" });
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
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    fireEvent.change(input, { target: { value: "asmr" } });
    fireEvent.keyDown(input, { key: "Enter" });
    settleTyping();
    expect(store.get(appModeAtom)).toBe("library");
    expect(store.get(libraryRouteAtom).selectedWorkId).toBe("RJ501011");
  });
});

describe("値一覧の検索語", () => {
  it("値一覧を直接開いたとき、URL の kw は検索欄に出る", () => {
    const store = createStore();
    seedAppMode(store, "library");
    seedLibraryRoute(store, { folderId: "by-cv", group: null, query: queryOf({ q: "foo" }) });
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

    expect(screen.getByPlaceholderText(PLACEHOLDER)).toHaveValue("foo");
  });
});

describe("スマートフォルダー一覧を取れるまで", () => {
  it("一覧が無い間は検索欄を入力できない", () => {
    const store = createStore();
    seedAppMode(store, "library");
    const queryClient = createTestQueryClient({ staleTime: Number.POSITIVE_INFINITY });
    queryClient.setQueryData(SCAN_QUERY_KEYS.candidates(), { scanCompleted: true, candidates: [] });
    queryClient.setQueryData(SCAN_QUERY_KEYS.last(), buildScanRecord());
    queryClient.setQueryData(SCAN_QUERY_KEYS.diagnostics(), buildScanDiagnostics());
    queryClient.setQueryData(WORK_QUERY_KEYS.scanNewCount(), 0);
    mockApi({ "GET /api/smart-folders": () => new Promise<Response>(() => {}) });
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

    expect(screen.getByPlaceholderText(PLACEHOLDER)).toBeDisabled();
  });
});

describe("値一覧からの検索は同じ値一覧に効く（ADR-0041）", () => {
  it("値一覧でも検索欄は有効", () => {
    const store = renderTopBar("");
    act(() => seedLibraryRoute(store, { folderId: "by-cv" }));
    const input = screen.getByPlaceholderText(PLACEHOLDER) as HTMLInputElement;

    expect(input).not.toBeDisabled();
  });

  it("値一覧で入力すると同じ値一覧のままキーワードが効き、タグも保たれる", () => {
    const store = renderTopBar("");
    act(() => seedLibraryRoute(store, { folderId: "by-cv", query: tagsQuery(["cv/藤田茜"]) }));
    const input = screen.getByPlaceholderText(PLACEHOLDER);

    fireEvent.change(input, { target: { value: "雨" } });
    settleTyping();
    const { folderId, group, query } = store.get(libraryRouteAtom);
    expect({ folderId, group, query }).toEqual({
      folderId: "by-cv",
      group: null,
      query: queryOf({ tags: ["cv/藤田茜"], q: "雨" }),
    });
  });

  it("作品一覧ではその一覧のままキーワードで絞る", () => {
    const store = renderTopBar("");
    act(() => seedLibraryRoute(store, { folderId: "fav" }));
    const input = screen.getByPlaceholderText(PLACEHOLDER);

    fireEvent.change(input, { target: { value: "雨" } });
    settleTyping();
    expect(store.get(libraryRouteAtom).folderId).toBe("fav");
    expect(keywordOf(store)).toBe("雨");
  });

  it("値一覧でも⌘Kで検索欄へフォーカスする", () => {
    const store = renderTopBar("");
    act(() => seedLibraryRoute(store, { folderId: "by-cv" }));
    const input = screen.getByPlaceholderText(PLACEHOLDER) as HTMLInputElement;
    input.blur();

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(document.activeElement).toBe(input);
  });
});

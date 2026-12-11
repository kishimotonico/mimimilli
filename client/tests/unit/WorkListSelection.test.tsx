import { EMPTY_QUERY } from "@mimimilli/shared";
import { queryOf } from "../helpers/queries";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../helpers/render";
import { Provider as JotaiProvider, createStore } from "jotai";
import userEvent from "@testing-library/user-event";
import { CancelledError } from "@tanstack/react-query";
import WorkListPane from "../../src/widgets/work-list/ui/WorkListPane";
import FilterChipBand from "../../src/features/library/ui/FilterChipBand";
import type { ResolvedLibraryView, WorksView } from "../../src/entities/library/resolveLibraryView";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { appRouteStore } from "../../src/entities/navigation/model/appRouteStore";
import { libraryWorkIdsQueryOptions } from "../../src/entities/library/queryOptions";
import { worksSelection } from "../../src/entities/library/model/libraryRequest";
import {
  folderWorksKey,
  viewSelectionScopeKey,
} from "../../src/entities/library/model/folderWorksRequest";
import type { WorkIdsSource } from "../../src/widgets/work-list/ui/workResultsProps";
import { workSelectionAtom } from "../../src/entities/library/model/workSelectionAtoms";
import { useReconcileWorkSelection } from "../../src/entities/library/model/useWorkSelection";
import { buildWorksView } from "./fixtures/libraryNav";
import { buildWorkListItem } from "../helpers/builders";
import { seedLibraryRoute } from "../helpers/route";
import { clearResizeObservers, flushAllResizeObservers, mockElementSize } from "./setup";

const toastError = vi.hoisted(() => vi.fn());
const onUnregister = vi.hoisted(() => vi.fn());
const mobile = vi.hoisted(() => ({ value: false }));
const enqueueRefs = vi.hoisted(() => vi.fn());

vi.mock("../../src/shared/ui/useMediaQuery", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMediaQuery: () => mobile.value,
}));

vi.mock(import("../../src/widgets/work-list/ui/WorkBulkActionsProvider"), () => ({
  useWorkBulkActions: () => ({ setBookmark: vi.fn(), addTag: vi.fn(), unregister: vi.fn() }),
}));

vi.mock("../../src/entities/player/model/usePlayWork", () => ({
  usePlayWork: () => ({
    playWork: vi.fn(),
    resumeWork: vi.fn(),
    playTrack: vi.fn(),
    enqueueRefs,
    playFiles: vi.fn(),
  }),
}));
vi.mock("../../src/shared/ui/useToast", () => ({
  useToast: () => ({ show: vi.fn(), error: toastError, dismiss: vi.fn() }),
}));

const works = Array.from({ length: 10 }, (_, i) =>
  buildWorkListItem({ id: `w${i}`, title: `作品 ${i}`, totalDurationSec: 0, trackCount: 0 }),
);
const allIds = works.map((w) => w.id);

let sizeMock: { restore: () => void };

beforeEach(() => {
  sizeMock = mockElementSize(300, 600) as unknown as { restore: () => void };
  toastError.mockClear();
  onUnregister.mockClear();
  mobile.value = false;
});

afterEach(() => {
  cleanup();
  sizeMock.restore();
  clearResizeObservers();
});

/** LibraryViewBody と同じく、選択と全件ID一覧との積を一覧の外で回す */
function Harness({ workIds, view }: { workIds: WorkIdsSource; view: ResolvedLibraryView }) {
  useReconcileWorkSelection(workIds.data?.ids);
  return (
    <WorkListPane
      works={works}
      selectionScopeKey={viewSelectionScopeKey(view)}
      worksQueryKey="k"
      pagination={{ hasNextPage: false }}
      emptyState={null}
      backgroundMenuItems={() => null}
      workIds={workIds}
      unregister={{ start: onUnregister, busy: false }}
    />
  );
}

const idleSource = (): WorkIdsSource => ({ data: undefined, fetchAll: vi.fn() });

async function renderList(workIds: WorkIdsSource = idleSource()) {
  const store = createStore();
  const tree = (source: WorkIdsSource, view: ResolvedLibraryView = buildWorksView()) => (
    <JotaiProvider store={store}>
      <Harness workIds={source} view={view} />
    </JotaiProvider>
  );
  const view = renderWithProviders(tree(workIds));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
    flushAllResizeObservers({ width: 300, height: 600 });
  });
  return {
    store,
    selectedWorkId: () => store.get(libraryRouteAtom).selectedWorkId,
    historyWrites: () =>
      store.set(appRouteStore.sync.takePendingOpsAtom).map((op: { write: string }) => op.write),
    rerender: (source: WorkIdsSource, nextView?: ResolvedLibraryView) =>
      view.rerender(tree(source, nextView)),
    unmount: view.unmount,
    container: view.container,
  };
}

const row = (i: number) => screen.getByRole("button", { name: new RegExp(`作品 ${i}を選択`) });
const selectedIds = () =>
  screen
    .queryAllByRole("button", { pressed: true })
    .map((el) => el.getAttribute("data-work-id"))
    .sort();

describe("作品リストの複数選択", () => {
  it("Ctrl+クリックで追加・解除し、2件以上のときだけカーソルを示す。1件に戻すと ?work= が復帰する", async () => {
    const { selectedWorkId } = await renderList();
    const user = userEvent.setup();

    await user.click(row(1));
    expect(selectedWorkId()).toBe("w1");

    await user.keyboard("{Control>}");
    await user.click(row(3));
    await user.keyboard("{/Control}");
    expect(selectedWorkId()).toBeNull();
    expect(selectedIds()).toEqual(["w1", "w3"]);
    expect(row(3)).toHaveClass("is-on", "is-focused");
    expect(row(1)).not.toHaveClass("is-focused");

    await user.keyboard("{Control>}");
    await user.click(row(3));
    await user.keyboard("{/Control}");
    expect(selectedWorkId()).toBe("w1");
    expect(selectedIds()).toEqual(["w1"]);
    expect(row(1)).not.toHaveClass("is-focused");
  });

  it("右クリックの「キューに追加」は、選んだ順ではなく一覧の並びで渡す", async () => {
    await renderList({
      data: { ids: allIds, bookmarkedIds: [] },
      fetchAll: vi.fn(),
    });
    const user = userEvent.setup();

    await user.click(row(5));
    await user.keyboard("{Control>}");
    await user.click(row(2));
    await user.keyboard("{/Control}");
    fireEvent.contextMenu(row(2));
    await user.hover(await screen.findByRole("menuitem", { name: "キューに追加" }));
    await user.click(await screen.findByRole("menuitem", { name: "次に再生" }));

    expect(enqueueRefs).toHaveBeenCalledExactlyOnceWith(
      [
        { kind: "work", workId: "w2" },
        { kind: "work", workId: "w5" },
      ],
      "next",
    );
  });

  it("2件以上から1件に減るときの ?work= は履歴を積まず置き換える。普通のクリックは今のまま", async () => {
    const { historyWrites } = await renderList();
    const user = userEvent.setup();

    await user.click(row(1));
    await user.keyboard("{Control>}");
    await user.click(row(3));
    historyWrites();
    await user.click(row(3));
    await user.keyboard("{/Control}");
    expect(historyWrites()).toEqual(["replace"]);

    await user.keyboard("{Control>}");
    await user.click(row(3));
    await user.keyboard("{/Control}");
    historyWrites();
    await user.click(row(5));
    expect(historyWrites()).toEqual(["push"]);
  });

  it("Shift+クリックでアンカーから範囲を選び、Shift+矢印で先端が動く", async () => {
    await renderList();
    const user = userEvent.setup();

    await user.click(row(1));
    await user.keyboard("{Shift>}");
    await user.click(row(3));
    await user.keyboard("{/Shift}");
    expect(selectedIds()).toEqual(["w1", "w2", "w3"]);
    expect(row(3)).toHaveClass("is-focused");

    row(3).focus();
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(selectedIds()).toEqual(["w1", "w2", "w3", "w4"]);
    await user.keyboard("{Shift>}{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}{/Shift}");
    expect(selectedIds()).toEqual(["w0", "w1"]);
  });

  it("Esc と背景のクリックで解除する", async () => {
    const { selectedWorkId, container } = await renderList();
    const user = userEvent.setup();

    await user.click(row(1));
    await user.keyboard("{Shift>}");
    await user.click(row(2));
    await user.keyboard("{/Shift}");
    await user.keyboard("{Escape}");
    expect(selectedWorkId()).toBeNull();
    expect(selectedIds()).toEqual([]);

    await user.click(row(1));
    await user.keyboard("{Shift>}");
    await user.click(row(2));
    await user.keyboard("{/Shift}");
    await user.click(container.querySelector("[data-work-list]")!);
    expect(selectedIds()).toEqual([]);
  });
});

describe("FilterChipBand の選択件数", () => {
  function renderBand(count: number, onClear = vi.fn()) {
    renderWithProviders(
      <FilterChipBand
        tagPrefixes={[]}
        query={EMPTY_QUERY}
        savedQuery={EMPTY_QUERY}
        onPlaceTag={() => {}}
        onReplaceTag={() => {}}
        onRemoveChip={() => {}}
        worksTotal={248}
        selection={{ count, onClear }}
      />,
    );
    return onClear;
  }

  it("2件以上で「12 / 248 件を選択」と解除の × を出す", async () => {
    const onClear = renderBand(12);
    expect(screen.getByText("12 / 248 件を選択")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "選択を解除" }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("1件以下では総数のままで × も出さない", () => {
    renderBand(1);
    expect(screen.getByText("248 件")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "選択を解除" })).toBeNull();
  });
});

describe("全件のID一覧", () => {
  it("ID一覧の取得キーは、作品一覧のキーの末尾に ids を足した形で、同じ無効化の対象になる", () => {
    const view = buildWorksView() as WorksView;
    const key = libraryWorkIdsQueryOptions(worksSelection(view)).queryKey;
    expect(key).toEqual([...folderWorksKey(view), "ids"]);
  });

  it("選択が空のとき、フォーカス中の行がカーソルになり、一覧は動かずフォーカスが残る", async () => {
    const fetchAll = vi.fn().mockResolvedValue({ ids: allIds, bookmarkedIds: [] });
    const { container, selectedWorkId } = await renderList({ data: undefined, fetchAll });
    const scroller = container.querySelector<HTMLElement>("[data-work-list]")!;
    const user = userEvent.setup();

    row(5).focus();
    const scrollTop = scroller.scrollTop;
    await user.keyboard("{Control>}a{/Control}");
    await vi.waitFor(() => expect(selectedIds()).toHaveLength(10));

    expect(fetchAll).toHaveBeenCalledTimes(1);
    expect(selectedWorkId()).toBeNull();
    expect(row(5)).toHaveClass("is-focused");
    expect(row(0)).not.toHaveClass("is-focused");
    expect(document.activeElement).toBe(row(5));
    expect(scroller.scrollTop).toBe(scrollTop);
  });

  it("未読み込みの分を含む、押した時点の全件を選ぶ", async () => {
    const fetchAll = vi
      .fn()
      .mockResolvedValue({ ids: [...allIds, "unloaded-1"], bookmarkedIds: [] });
    await renderList({ data: undefined, fetchAll });
    const user = userEvent.setup();

    await user.click(row(2));
    await user.keyboard("{Control>}a{/Control}");
    await vi.waitFor(() => expect(selectedIds()).toHaveLength(10));
    expect(row(2)).toHaveClass("is-focused");
  });

  it("取得を待つ間に一覧に入る作品の集合が変わったら結果を捨て、並びだけが変わったら捨てない", async () => {
    type Ids = { ids: string[]; bookmarkedIds: string[] };
    let resolve: (value: Ids) => void = () => {};
    const fetchAll = vi.fn(() => new Promise<Ids>((r) => (resolve = r)));
    const source: WorkIdsSource = { data: undefined, fetchAll };
    const { rerender } = await renderList(source);
    const user = userEvent.setup();

    await user.click(row(2));
    await user.keyboard("{Control>}a{/Control}");
    rerender(source, buildWorksView({ query: queryOf({ q: "雨" }) }));
    await act(async () => resolve({ ids: allIds, bookmarkedIds: [] }));
    expect(selectedIds()).toEqual(["w2"]);

    rerender(source);
    await user.click(row(2));
    await user.keyboard("{Control>}a{/Control}");
    rerender(source, buildWorksView({ sort: "title-asc" }));
    await act(async () => resolve({ ids: allIds, bookmarkedIds: [] }));
    expect(selectedIds()).toHaveLength(10);
  });

  it("取得を待つ間に一覧が外れたら、結果で選択を作らない", async () => {
    type Ids = { ids: string[]; bookmarkedIds: string[] };
    let resolve: (value: Ids) => void = () => {};
    const fetchAll = vi.fn(() => new Promise<Ids>((r) => (resolve = r)));
    const { store, unmount } = await renderList({ data: undefined, fetchAll });
    const user = userEvent.setup();

    await user.click(row(2));
    await user.keyboard("{Control>}a{/Control}");
    unmount();
    await act(async () => resolve({ ids: allIds, bookmarkedIds: [] }));
    expect(store.get(workSelectionAtom).ids.size).toBeLessThan(2);
  });

  it("幅をまたいでスクロール要素が作り直されても、Ctrl+A と Delete が効く", async () => {
    const fetchAll = vi.fn().mockResolvedValue({ ids: allIds, bookmarkedIds: [] });
    const source: WorkIdsSource = { data: undefined, fetchAll };
    const { rerender } = await renderList(source);
    const user = userEvent.setup();

    mobile.value = true;
    rerender(source);
    mobile.value = false;
    rerender(source);

    await user.click(row(1));
    await user.keyboard("{Control>}a{/Control}");
    await vi.waitFor(() => expect(selectedIds()).toHaveLength(10));
    await user.keyboard("{Delete}");
    expect(onUnregister).toHaveBeenCalledTimes(1);
  });

  it("取得が取り消されたときは、トーストを出さず黙って捨てる", async () => {
    const fetchAll = vi.fn().mockRejectedValue(new CancelledError());
    await renderList({ data: undefined, fetchAll });
    const user = userEvent.setup();

    await user.click(row(2));
    await user.keyboard("{Control>}a{/Control}");
    await vi.waitFor(() => expect(fetchAll).toHaveBeenCalled());
    await act(async () => {});
    expect(toastError).not.toHaveBeenCalled();
    expect(selectedIds()).toEqual(["w2"]);
  });

  it("取得に失敗したらエラーのトーストを出し、選択は変えない", async () => {
    const fetchAll = vi.fn().mockRejectedValue(new Error("boom"));
    await renderList({ data: undefined, fetchAll });
    const user = userEvent.setup();

    await user.click(row(2));
    await user.keyboard("{Control>}a{/Control}");
    await vi.waitFor(() => expect(toastError).toHaveBeenCalledWith("全件を選べませんでした"));
    expect(selectedIds()).toEqual(["w2"]);
  });

  it("選択は ID一覧との積になり、一覧から消えて1件になったら ?work= に載る（履歴は置き換え）", async () => {
    const source = (ids: string[]): WorkIdsSource => ({
      data: { ids, bookmarkedIds: [] },
      fetchAll: vi.fn(),
    });
    const { rerender, selectedWorkId, historyWrites } = await renderList(source(allIds));
    const user = userEvent.setup();

    await user.click(row(1));
    await user.keyboard("{Shift>}");
    await user.click(row(3));
    await user.keyboard("{/Shift}");
    expect(selectedIds()).toEqual(["w1", "w2", "w3"]);

    rerender(source(allIds.filter((id) => id !== "w2")));
    await vi.waitFor(() => expect(selectedIds()).toEqual(["w1", "w3"]));

    historyWrites();
    rerender(source(["w1", "w4"]));
    await vi.waitFor(() => expect(selectedWorkId()).toBe("w1"));
    expect(historyWrites().at(-1)).toBe("replace");
  });

  it("ID一覧が無い間は積を取らない", async () => {
    const { rerender } = await renderList(idleSource());
    const user = userEvent.setup();
    await user.click(row(1));
    await user.keyboard("{Shift>}");
    await user.click(row(2));
    await user.keyboard("{/Shift}");
    rerender(idleSource());
    expect(selectedIds()).toEqual(["w1", "w2"]);
  });
});

describe("Delete・Backspace の登録解除", () => {
  it("選択があれば選択中の作品で登録解除を始め、修飾キー付きと選択が空のときは受けない", async () => {
    await renderList();
    const user = userEvent.setup();

    row(1).focus();
    await user.keyboard("{Delete}");
    expect(onUnregister).not.toHaveBeenCalled();

    await user.click(row(1));
    await user.keyboard("{Shift>}");
    await user.click(row(2));
    await user.keyboard("{/Shift}");
    await user.keyboard("{Control>}{Backspace}{/Control}");
    expect(onUnregister).not.toHaveBeenCalled();
    await user.keyboard("{Backspace}");
    expect(onUnregister).toHaveBeenCalledWith(["w1", "w2"]);
  });

  it("モバイル幅では受けない", async () => {
    mobile.value = true;
    await renderList();
    const user = userEvent.setup();
    await user.click(row(1));
    await user.keyboard("{Delete}");
    expect(onUnregister).not.toHaveBeenCalled();
  });
});

describe("選択の状態の掃除", () => {
  it("route に別の作品が入ると、古い複数選択は戻らない", async () => {
    const { store } = await renderList();
    const user = userEvent.setup();

    await user.click(row(1));
    await user.keyboard("{Shift>}");
    await user.click(row(2));
    await user.keyboard("{/Shift}");
    expect(selectedIds()).toEqual(["w1", "w2"]);

    act(() => seedLibraryRoute(store, { selectedWorkId: "w7" }));
    expect(selectedIds()).toEqual(["w7"]);
    await user.keyboard("{Escape}");
    expect(selectedIds()).toEqual([]);
  });
});

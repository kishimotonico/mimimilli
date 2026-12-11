// チップのポップオーバー（ChipEditor）。LibraryView と実際のナビゲーションを通して、履歴・効かせる時点・戻し方を確かめる。
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_QUERY, type LibraryQuery } from "@mimimilli/shared";
import LibraryView from "../../src/features/library/ui/LibraryView";
import { WorkBulkActionsProvider } from "../../src/widgets/work-list/ui/WorkBulkActionsProvider";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import type { AppRoute } from "../../src/entities/navigation/model/appRoute";
import { appRouteStore } from "../../src/entities/navigation/model/appRouteStore";
import { RECENT_VALUES_STORAGE_KEY } from "../../src/entities/library/recentValues";
import { mockApi } from "../helpers/api";
import { appShellRoutes } from "../helpers/appShellApi";
import { buildWorkListItem, buildWorksPage } from "../helpers/builders";
import { clearPendingOps, pendingWrites, seedLibraryRoute } from "../helpers/route";
import { createSmartFolderQueryClient } from "../helpers/smartFolders";

vi.mock(import("../../src/entities/player/model/usePlayWork"), () => ({
  usePlayWork: () => ({
    playWork: vi.fn(),
    resumeWork: vi.fn(),
    playTrack: vi.fn(),
    enqueueWorks: vi.fn(),
    enqueueTrack: vi.fn(),
    playFiles: vi.fn(),
  }),
}));

beforeEach(() => localStorage.clear());
afterEach(cleanup);

function renderWithQuery(query: LibraryQuery) {
  mockApi(
    appShellRoutes({
      "POST /api/library/works": () =>
        buildWorksPage([buildWorkListItem({ id: "a", title: "作品a" })]),
      "POST /api/library/groups": [],
    }),
  );
  const store = createStore();
  seedLibraryRoute(store, { folderId: "all", group: null, query });
  render(
    <QueryClientProvider client={createSmartFolderQueryClient()}>
      <JotaiProvider store={store}>
        <WorkBulkActionsProvider>
          <LibraryNavigationProvider>
            <LibraryView dockedBarActive={false} />
          </LibraryNavigationProvider>
        </WorkBulkActionsProvider>
      </JotaiProvider>
    </QueryClientProvider>,
  );
  clearPendingOps(store);
  return store;
}

const query = (patch: Partial<LibraryQuery>): LibraryQuery => ({ ...EMPTY_QUERY, ...patch });
const chipButton = (name: RegExp) => screen.findByRole("button", { name });
const routeQuery = (store: ReturnType<typeof createStore>) => store.get(libraryRouteAtom).query;

describe("ChipEditor: 日数", () => {
  it("「追加日: 30日以内」を 7 にして Enter すると 7日以内になり、履歴が1つだけ積まれて閉じる", async () => {
    const store = renderWithQuery(query({ added: { kind: "within", days: 30 } }));

    await userEvent.click(await chipButton(/^追加日: 30日以内（値を直す）/));
    const input = await screen.findByRole("textbox", { name: "日以内の日数" });
    await userEvent.clear(input);
    await userEvent.type(input, "7");
    await userEvent.keyboard("{Enter}");

    expect(routeQuery(store)?.added).toEqual({ kind: "within", days: 7 });
    expect(pendingWrites(store)).toEqual(["push"]);
    expect(await chipButton(/^追加日: 7日以内（値を直す）/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("radiogroup")).toBeNull());
  });

  it("空の行の入力に打っている途中では効かず、Enter で効く（行が選ばれても、値が入るまで効かない）", async () => {
    const store = renderWithQuery(query({ lastPlayed: { kind: "before", days: 30 } }));
    await userEvent.click(await chipButton(/^最終再生: 30日より前（値を直す）/));
    const within = await screen.findByRole("textbox", { name: "日以内の日数" });

    await userEvent.click(within);
    expect(within).toHaveValue("");
    expect(screen.getByRole("radio", { name: "日以内" })).toBeChecked();
    await userEvent.type(within, "7");

    expect(pendingWrites(store)).toEqual([]);
    expect(routeQuery(store)?.lastPlayed).toEqual({ kind: "before", days: 30 });
    expect(
      screen.getByRole("button", { name: /^最終再生: 30日より前（値を直す）/ }),
    ).toBeInTheDocument();

    await userEvent.keyboard("{Enter}");

    expect(routeQuery(store)?.lastPlayed).toEqual({ kind: "within", days: 7 });
    expect(pendingWrites(store)).toEqual(["push"]);
    expect(await chipButton(/^最終再生: 7日以内（値を直す）/)).toBeInTheDocument();
  });

  it("表記だけを直したあと（あめ → アメ）の本当の変化が、最初の push になる（履歴を上書きしない）", async () => {
    const store = renderWithQuery(query({ keyword: [{ text: "あめ", exclude: false }] }));
    await userEvent.click(await chipButton(/^あめ（値を直す）/));
    const input = await screen.findByRole("textbox", { name: "キーワード" });

    await userEvent.clear(input);
    await userEvent.type(input, "アメ");
    await userEvent.tab();
    expect(pendingWrites(store)).toEqual([]);

    await userEvent.clear(input);
    await userEvent.type(input, "雨");
    await userEvent.keyboard("{Enter}");

    expect(pendingWrites(store)).toEqual(["push"]);
  });

  it("開いている間は、1回目に効かせたとき push、2回目からは replace。打っている途中では効かせない", async () => {
    const store = renderWithQuery(query({ added: { kind: "within", days: 30 } }));
    await userEvent.click(await chipButton(/^追加日: 30日以内（値を直す）/));
    const input = await screen.findByRole("textbox", { name: "日以内の日数" });

    await userEvent.clear(input);
    await userEvent.type(input, "9");
    expect(pendingWrites(store)).toEqual([]);
    await userEvent.tab();
    expect(pendingWrites(store)).toEqual(["push"]);

    await userEvent.clear(input);
    await userEvent.type(input, "5");
    await userEvent.keyboard("{Enter}");

    expect(pendingWrites(store)).toEqual(["push", "replace"]);
    expect(routeQuery(store)?.added).toEqual({ kind: "within", days: 5 });
  });

  it("日本語入力の変換確定の Enter（isComposing）では効かせない", async () => {
    const store = renderWithQuery(query({ added: { kind: "within", days: 30 } }));
    await userEvent.click(await chipButton(/^追加日: 30日以内（値を直す）/));
    const input = await screen.findByRole("textbox", { name: "日以内の日数" });
    await userEvent.clear(input);
    await userEvent.type(input, "7");

    fireEvent.keyDown(input, { key: "Enter", isComposing: true, keyCode: 229 });

    expect(pendingWrites(store)).toEqual([]);
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
  });

  it("閉じると、打ちかけの値を効かせ、最近使った値に記録する", async () => {
    const store = renderWithQuery(query({ added: { kind: "within", days: 30 } }));
    await userEvent.click(await chipButton(/^追加日: 30日以内（値を直す）/));
    const input = await screen.findByRole("textbox", { name: "日以内の日数" });
    await userEvent.clear(input);
    await userEvent.type(input, "12");

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(routeQuery(store)?.added).toEqual({ kind: "within", days: 12 }));
    const recent = JSON.parse(localStorage.getItem(RECENT_VALUES_STORAGE_KEY)!);
    expect(recent.added).toEqual([{ kind: "within", days: 12 }]);
  });
});

describe("ChipEditor: 日付の選択肢", () => {
  it("選ばれた丸をもう一度押すと、開いたまま何も選ばれていない状態になり、閉じるとチップが消える（履歴は1つ）", async () => {
    const store = renderWithQuery(query({ added: { kind: "within", days: 30 } }));
    await userEvent.click(await chipButton(/^追加日: 30日以内（値を直す）/));

    await userEvent.click(await screen.findByRole("radio", { name: "日以内" }));

    await waitFor(() =>
      expect(
        screen
          .getAllByRole("radio")
          .every((radio) => radio.getAttribute("aria-checked") === "false"),
      ).toBe(true),
    );
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
    expect(routeQuery(store)?.added).toEqual({ kind: "within", days: 30 });
    expect(pendingWrites(store)).toEqual([]);

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(routeQuery(store)?.added ?? null).toBeNull());
    expect(pendingWrites(store)).toEqual(["push"]);
    await waitFor(() => expect(screen.queryByRole("button", { name: /^追加日/ })).toBeNull());
  });

  it("外したあと、閉じる前に別の行を選べば、その値が効いてチップは消えない", async () => {
    const store = renderWithQuery(query({ added: { kind: "within", days: 30 } }));
    await userEvent.click(await chipButton(/^追加日: 30日以内（値を直す）/));
    await userEvent.click(await screen.findByRole("radio", { name: "日以内" }));

    const before = screen.getByRole("textbox", { name: "日より前の日数" });
    await userEvent.click(before);
    await userEvent.type(before, "5");
    await userEvent.keyboard("{Enter}");

    expect(routeQuery(store)?.added).toEqual({ kind: "before", days: 5 });
    expect(pendingWrites(store)).toEqual(["push"]);
    expect(await chipButton(/^追加日: 5日より前（値を直す）/)).toBeInTheDocument();
  });

  it("カレンダーは開くまで組み立てず、開くとフォーカスが入り、Esc ではカレンダーだけが閉じる。日付を選ぶと入力に入って効く", async () => {
    const store = renderWithQuery(query({ added: { kind: "within", days: 30 } }));
    await userEvent.click(await chipButton(/^追加日: 30日以内（値を直す）/));
    await screen.findByRole("radiogroup");
    expect(screen.queryAllByRole("gridcell")).toHaveLength(0);

    await userEvent.click(screen.getByRole("button", { name: "始めの日付のカレンダー" }));

    // 月の1日。表示している月の外の日（無効）は除く
    const firstOfMonth = async () =>
      (await screen.findAllByLabelText(/月1日(?!\d)/)).find(
        (cell) => !cell.hasAttribute("data-disabled"),
      )!;
    const day = await firstOfMonth();
    await waitFor(() => expect(document.activeElement?.closest(".mll-cal")).not.toBeNull());

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryAllByRole("gridcell")).toHaveLength(0));
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "始めの日付のカレンダー" }));
    await userEvent.click(await firstOfMonth());

    expect(day).toBeDefined();
    await waitFor(() =>
      expect(routeQuery(store)?.added).toMatchObject({ kind: "range", to: null }),
    );
    expect((screen.getByRole("textbox", { name: "始めの日付" }) as HTMLInputElement).value).toMatch(
      /^\d{4}\/\d{2}\/01$/,
    );
  });

  it("年は Ark の Select で選ぶ。リストを開いても親のポップオーバーは閉じず、選ぶと効く", async () => {
    const store = renderWithQuery(query({ added: { kind: "within", days: 30 } }));
    await userEvent.click(await chipButton(/^追加日: 30日以内（値を直す）/));

    await userEvent.click(await screen.findByRole("combobox", { name: "年" }));
    const option = await screen.findByRole("option", { name: "2024" });
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();

    await userEvent.click(option);

    await waitFor(() => expect(routeQuery(store)?.added).toEqual({ kind: "year", year: "2024" }));
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
    expect(await chipButton(/^追加日: 2024年（値を直す）/)).toBeInTheDocument();
    expect(pendingWrites(store)).toEqual(["push"]);
  });
});

describe("ChipEditor: 閉じ方", () => {
  it("履歴の戻る・進むで検索条件が替わったら、開いたままにせず、効かせも記録もしないで閉じる", async () => {
    const store = renderWithQuery(query({ added: { kind: "within", days: 30 } }));
    const original = routeQuery(store);
    await userEvent.click(await chipButton(/^追加日: 30日以内（値を直す）/));
    const input = await screen.findByRole("textbox", { name: "日以内の日数" });
    await userEvent.clear(input);
    await userEvent.type(input, "9");
    await userEvent.tab();
    expect(routeQuery(store)?.added).toEqual({ kind: "within", days: 9 });
    clearPendingOps(store);

    act(() =>
      store.set(
        appRouteStore.sync.applyFromHistoryAtom,
        (route: AppRoute) => ({ ...route, library: { ...route.library, query: original } }),
        "back",
      ),
    );

    await waitFor(() => expect(screen.queryByRole("radiogroup")).toBeNull());
    expect(routeQuery(store)).toEqual(original);
    expect(pendingWrites(store)).toEqual([]);
    expect(localStorage.getItem(RECENT_VALUES_STORAGE_KEY)).toBeNull();
  });

  it("下書きのあるまま × を押すと、下書きは効かせず、履歴は外す1手だけ", async () => {
    const store = renderWithQuery(query({ added: { kind: "within", days: 30 } }));
    await userEvent.click(await chipButton(/^追加日: 30日以内（値を直す）/));
    const input = await screen.findByRole("textbox", { name: "日以内の日数" });
    await userEvent.clear(input);
    await userEvent.type(input, "9");

    await userEvent.click(screen.getByRole("button", { name: "追加日: 30日以内を解除" }));

    await waitFor(() => expect(routeQuery(store)?.added ?? null).toBeNull());
    expect(pendingWrites(store)).toEqual(["push"]);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(localStorage.getItem(RECENT_VALUES_STORAGE_KEY)).toBeNull();
  });

  it("本物のマウスの順（pointerdown → mousedown → しばらくして pointerup → mouseup → click）で × を押しても、外のクリックとして閉じず、下書きは効かせない", async () => {
    const store = renderWithQuery(query({ added: { kind: "within", days: 7 } }));
    await userEvent.click(await chipButton(/^追加日: 7日以内（値を直す）/));
    const input = await screen.findByRole("textbox", { name: "日以内の日数" });
    await userEvent.clear(input);
    await userEvent.type(input, "88");
    const remove = screen.getByRole("button", { name: "追加日: 7日以内を解除" });

    fireEvent.pointerDown(remove, { pointerType: "mouse", button: 0 });
    fireEvent.mouseDown(remove);
    // zag の「外のクリック」は押した直後（click の前）に判定される。その間に確定が走らないこと
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(pendingWrites(store)).toEqual([]);
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
    fireEvent.pointerUp(remove, { pointerType: "mouse", button: 0 });
    fireEvent.mouseUp(remove);
    fireEvent.click(remove);

    await waitFor(() => expect(routeQuery(store)?.added ?? null).toBeNull());
    expect(pendingWrites(store)).toEqual(["push"]);
    expect(localStorage.getItem(RECENT_VALUES_STORAGE_KEY)).toBeNull();
  });

  it("閉じずにチップが消えたとき、すでに効かせた値は最近使った値に記録する（下書きは効かせない）", async () => {
    const store = renderWithQuery(query({ added: { kind: "within", days: 30 } }));
    await userEvent.click(await chipButton(/^追加日: 30日以内（値を直す）/));
    const input = await screen.findByRole("textbox", { name: "日以内の日数" });
    await userEvent.clear(input);
    await userEvent.type(input, "9");
    await userEvent.tab();
    await userEvent.clear(input);
    await userEvent.type(input, "4");

    act(() => seedLibraryRoute(store, { query: query({}) }));

    await waitFor(() => expect(screen.queryByRole("radiogroup")).toBeNull());
    const recent = JSON.parse(localStorage.getItem(RECENT_VALUES_STORAGE_KEY)!);
    expect(recent.added).toEqual([{ kind: "within", days: 9 }]);
  });
});

describe("ChipEditor: 長さ", () => {
  it("下限 > 上限は効かせず枠を danger にし、開いたまま。そのまま閉じると開く前の値に戻る", async () => {
    const store = renderWithQuery(query({ duration: { minMin: null, maxMin: 30 } }));
    await userEvent.click(await chipButton(/^長さ: 〜30分（値を直す）/));
    const min = await screen.findByRole("textbox", { name: "下限" });

    await userEvent.type(min, "40");
    await userEvent.keyboard("{Enter}");

    expect(min).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("textbox", { name: "上限" })).toHaveAttribute("aria-invalid", "true");
    expect(pendingWrites(store)).toEqual([]);
    expect(screen.getByRole("textbox", { name: "下限" })).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("textbox", { name: "下限" })).toBeNull());
    expect(routeQuery(store)?.duration).toEqual({ minMin: null, maxMin: 30 });
    expect(pendingWrites(store)).toEqual([]);
    expect(await chipButton(/^長さ: 〜30分（値を直す）/)).toBeInTheDocument();
  });

  it("下限 > 上限は、打っただけで枠を danger にする（効かせはしない）。直せば赤が消える", async () => {
    const store = renderWithQuery(query({ duration: { minMin: null, maxMin: 30 } }));
    await userEvent.click(await chipButton(/^長さ: 〜30分（値を直す）/));
    const min = await screen.findByRole("textbox", { name: "下限" });
    const max = screen.getByRole("textbox", { name: "上限" });
    expect(min).not.toHaveAttribute("aria-invalid");

    await userEvent.type(min, "60");

    expect(min).toHaveAttribute("aria-invalid", "true");
    expect(max).toHaveAttribute("aria-invalid", "true");
    expect(pendingWrites(store)).toEqual([]);

    await userEvent.clear(min);
    await userEvent.type(min, "10");
    expect(min).not.toHaveAttribute("aria-invalid");
  });

  it("片方だけなら以上・以下。両方入れれば範囲になる", async () => {
    const store = renderWithQuery(query({ duration: { minMin: null, maxMin: 30 } }));
    await userEvent.click(await chipButton(/^長さ: 〜30分（値を直す）/));
    await userEvent.type(await screen.findByRole("textbox", { name: "下限" }), "10");
    await userEvent.keyboard("{Enter}");

    expect(routeQuery(store)?.duration).toEqual({ minMin: 10, maxMin: 30 });
  });
});

describe("ChipEditor: ほかの欄", () => {
  it("お気に入りは「なし」を押すと効かせて閉じる", async () => {
    const store = renderWithQuery(query({ bookmarked: true }));
    await userEvent.click(await chipButton(/^お気に入り: あり（値を直す）/));

    await userEvent.click(await screen.findByRole("button", { name: "なし" }));

    expect(routeQuery(store)?.bookmarked).toBe(false);
    expect(pendingWrites(store)).toEqual(["push"]);
  });

  it("キーワードは Enter で語を置き換える。- の付いた語は除外", async () => {
    const store = renderWithQuery(query({ keyword: [{ text: "耳かき", exclude: false }] }));
    await userEvent.click(await chipButton(/^耳かき（値を直す）/));
    const input = await screen.findByRole("textbox", { name: "キーワード" });
    await userEvent.clear(input);
    await userEvent.type(input, "雨 -風");
    await userEvent.keyboard("{Enter}");

    expect(routeQuery(store)?.keyword).toEqual([
      { text: "雨", exclude: false },
      { text: "風", exclude: true },
    ]);
  });

  it("条件式は全文を読むだけで、入力を持たない", async () => {
    renderWithQuery(
      query({
        extra: {
          type: "or",
          children: [
            { type: "tag", tag: "a" as never },
            { type: "tag", tag: "b" as never },
          ],
        },
      }),
    );
    await userEvent.click(await chipButton(/^タグ: a or タグ: b（値を直す）/));

    expect(await screen.findByText("タグ: a or タグ: b", { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});

// 条件のモーダル（バーの「条件」）。LibraryView と実際のナビゲーションを通して、下書き・適用・キャンセル・件数・保存への引き継ぎを確かめる。
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_QUERY, japaneseSortKey, type LibraryQuery } from "@mimimilli/shared";
import LibraryView from "../../src/features/library/ui/LibraryView";
import { WorkBulkActionsProvider } from "../../src/widgets/work-list/ui/WorkBulkActionsProvider";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { RECENT_VALUES_STORAGE_KEY } from "../../src/entities/library/recentValues";
import { smartFolderDialogAtom } from "../../src/features/library/model/atoms";
import { groupsQueryOf, mockApi } from "../helpers/api";
import { appShellRoutes } from "../helpers/appShellApi";
import { buildGroupValueItem, buildWorkListItem, buildWorksPage } from "../helpers/builders";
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

function renderLibrary(
  patch: { folderId?: string; group?: string | null; query?: LibraryQuery | null } = {},
) {
  const api = mockApi(
    appShellRoutes({
      "POST /api/library/works": () =>
        buildWorksPage([buildWorkListItem({ id: "a", title: "作品a" })]),
      "POST /api/library/groups": (request) => {
        const groupBy = groupsQueryOf(request).groupBy;
        if (groupBy === "tag") {
          const items = ["cv/霧島レイ", "cv/天音かなで"].map((value) =>
            buildGroupValueItem({ value, sortKey: japaneseSortKey(value), count: 3 }),
          );
          return { items, paths: [{ path: "cv", count: 6 }] };
        }
        const bookmarked = (request.body as { query?: LibraryQuery }).query?.bookmarked === true;
        return (bookmarked ? ["藤田茜"] : ["藤田茜", "霧島レイ", "青木みお"]).map((value) =>
          buildGroupValueItem({ value, sortKey: japaneseSortKey(value), count: 2 }),
        );
      },
    }),
  );
  const store = createStore();
  seedLibraryRoute(store, { folderId: "all", group: null, query: null, ...patch });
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
  return { api, store };
}

const query = (patch: Partial<LibraryQuery>): LibraryQuery => ({ ...EMPTY_QUERY, ...patch });
const routeQuery = (store: ReturnType<typeof createStore>) => store.get(libraryRouteAtom).query;

async function openModal() {
  await userEvent.click(await screen.findByRole("button", { name: "条件" }));
  return screen.findByRole("dialog", { name: "絞り込み" });
}

describe("条件のモーダル", () => {
  it("全種類の行をいつも並べる（条件式は持っているときだけ）。何も効いていなければバーは「＋タグ」と「条件」だけ", async () => {
    renderLibrary();
    const bar = (await screen.findByRole("button", { name: "条件" })).closest(".mll-tagband")!;
    expect(
      within(bar as HTMLElement)
        .getAllByRole("button")
        .map((button) => button.textContent?.trim()),
    ).toEqual(expect.arrayContaining(["＋タグ", "条件"]));
    expect(bar.querySelectorAll(".mll-chip")).toHaveLength(0);

    const dialog = await openModal();

    expect(
      [...dialog.querySelectorAll(".mll-qf__k")].map((element) => element.textContent),
    ).toEqual(["キーワード", "タグ", "追加日", "最終再生", "長さ", "お気に入り", "エラー"]);
    expect(within(dialog).getByRole("button", { name: "＋タグ" })).toHaveFocus();
  });

  it("追加日・最終再生・長さ・お気に入り・エラーを足して「適用」すると、バーに同じ文言のチップが出て、履歴は1つだけ積まれる", async () => {
    const { store } = renderLibrary();
    const dialog = await openModal();

    // 追加日: 値のボタンから日付の選択肢（チップと同じ）を開き、日数を入れて Enter
    await userEvent.click(within(dialog).getByRole("button", { name: "追加日" }));
    const days = await screen.findByRole("textbox", { name: "日以内の日数" });
    // 日付のポップオーバーはモーダルの外へ portal されるが、引き金の aria-controls でモーダルの内側として扱われ、入力にフォーカスできる
    expect(within(dialog).getByRole("button", { name: "追加日" })).toHaveAttribute("aria-controls");
    await waitFor(() => expect(days).toHaveFocus());
    await userEvent.type(days, "7");
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "日以内の日数" })).toBeNull());
    expect(within(dialog).getByRole("button", { name: "追加日" })).toHaveTextContent("7日以内");

    // 最終再生: 「再生したことがない」（選択肢の行）を押し、Esc で閉じる
    await userEvent.click(within(dialog).getByRole("button", { name: "最終再生" }));
    await userEvent.click(await screen.findByRole("button", { name: "再生したことがない" }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "再生したことがない" })).toBeNull(),
    );
    expect(within(dialog).getByRole("button", { name: "最終再生" })).toHaveTextContent("なし");

    // 長さ: 下限・上限
    await userEvent.type(within(dialog).getByRole("textbox", { name: "下限" }), "10");
    await userEvent.type(within(dialog).getByRole("textbox", { name: "上限" }), "30");
    await userEvent.keyboard("{Enter}");

    // お気に入り・エラー: ToggleGroup
    await userEvent.click(
      within(within(dialog).getByRole("radiogroup", { name: "お気に入り" })).getByRole("radio", {
        name: "あり",
      }),
    );
    await userEvent.click(
      within(within(dialog).getByRole("radiogroup", { name: "エラー" })).getByRole("radio", {
        name: "なし",
      }),
    );
    expect(pendingWrites(store)).toEqual([]);
    expect(routeQuery(store)).toBeNull();

    await userEvent.click(within(dialog).getByRole("button", { name: "適用" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "絞り込み" })).toBeNull());
    expect(routeQuery(store)).toMatchObject({
      added: { kind: "within", days: 7 },
      lastPlayed: { kind: "missing" },
      duration: { minMin: 10, maxMin: 30 },
      bookmarked: true,
      error: false,
    });
    expect(pendingWrites(store)).toEqual(["push"]);
    for (const text of [
      "追加日: 7日以内",
      "最終再生: なし",
      "長さ: 10〜30分",
      "お気に入り: あり",
      "エラー: なし",
    ]) {
      expect(
        await screen.findByRole("button", { name: `${text}（値を直す）` }),
      ).toBeInTheDocument();
    }
    // 「適用」のときに、最近使った値を記録する
    const recent = JSON.parse(localStorage.getItem(RECENT_VALUES_STORAGE_KEY)!);
    expect(recent.added).toEqual([{ kind: "within", days: 7 }]);
    expect(recent.duration).toEqual([{ minMin: 10, maxMin: 30 }]);
  });

  it("選んだものをもう一度押すと外れ、右端の × でも外れる。キャンセルは下書きを捨てて何も効かせない", async () => {
    const { store } = renderLibrary();
    const dialog = await openModal();
    const favorite = within(dialog).getByRole("radiogroup", { name: "お気に入り" });

    await userEvent.click(within(favorite).getByRole("radio", { name: "あり" }));
    expect(within(favorite).getByRole("radio", { name: "あり" })).toHaveAttribute(
      "data-state",
      "on",
    );
    await userEvent.click(within(favorite).getByRole("radio", { name: "あり" }));
    expect(within(favorite).getByRole("radio", { name: "あり" })).toHaveAttribute(
      "data-state",
      "off",
    );

    await userEvent.click(within(favorite).getByRole("radio", { name: "なし" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "お気に入りを外す" }));
    expect(within(dialog).queryByRole("button", { name: "お気に入りを外す" })).toBeNull();

    await userEvent.click(within(favorite).getByRole("radio", { name: "あり" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "絞り込み" })).toBeNull());
    expect(routeQuery(store)).toBeNull();
    expect(pendingWrites(store)).toEqual([]);
  });

  it("長さの下書きが通らない間は、枠を danger にして「適用」と保存を押せない", async () => {
    renderLibrary({ query: query({ duration: { minMin: null, maxMin: 30 } }) });
    const dialog = await openModal();

    await userEvent.type(within(dialog).getByRole("textbox", { name: "下限" }), "60");

    expect(within(dialog).getByRole("textbox", { name: "下限" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(within(dialog).getByRole("button", { name: "適用" })).toBeDisabled();
  });

  it("件数は、下書きを適用後の一覧と同じ本文（検索条件・選んだ値）で数える（POST /library/works の limit: 0）", async () => {
    const { api } = renderLibrary({ folderId: "by-cv", group: "霧島レイ" });
    const dialog = await openModal();
    expect(within(dialog).getByText("選んだ値")).toBeInTheDocument();

    await userEvent.click(
      within(within(dialog).getByRole("radiogroup", { name: "お気に入り" })).getByRole("radio", {
        name: "あり",
      }),
    );

    await waitFor(() => {
      const bodies = api
        .requestsTo("POST /api/library/works")
        .map((request) => request.body as { limit?: number; query: LibraryQuery; group?: unknown });
      const last = bodies.filter((body) => body.limit === 0).at(-1);
      expect(last).toMatchObject({
        limit: 0,
        query: { bookmarked: true },
        group: { by: { kind: "prefix", prefix: "cv" }, value: "霧島レイ" },
      });
    });
  });

  it("適用せずに「検索を保存…」へ進むと、条件のモーダルは閉じ、下書きのまま保存のダイアログに替わる。route は変わらない", async () => {
    const { store } = renderLibrary();
    const dialog = await openModal();
    await userEvent.click(
      within(within(dialog).getByRole("radiogroup", { name: "お気に入り" })).getByRole("radio", {
        name: "あり",
      }),
    );

    await userEvent.click(within(dialog).getByRole("button", { name: "検索を保存…" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "絞り込み" })).toBeNull());
    const target = store.get(smartFolderDialogAtom);
    expect(target).toMatchObject({ kind: "save", draft: { query: { bookmarked: true } } });
    expect(routeQuery(store)).toBeNull();
    expect(pendingWrites(store)).toEqual([]);
  });
});

describe("条件のモーダル（値一覧）", () => {
  it("値一覧で開くと、足元の件数はバーと同じ単位（値の数）で、下書きで数え直す", async () => {
    renderLibrary({ folderId: "by-cv" });
    const dialog = await openModal();
    const count = dialog.querySelector(".mll-qf__count")!;
    await waitFor(() => expect(count).toHaveTextContent(/3 件/));
    expect(count.textContent).toMatch(/\S+\s3 件/);

    await userEvent.click(
      within(within(dialog).getByRole("radiogroup", { name: "お気に入り" })).getByRole("radio", {
        name: "あり",
      }),
    );

    await waitFor(() => expect(count).toHaveTextContent(/1 件/));
    expect(count.textContent).toMatch(/\S+\s1 件/);
  });

  it("モーダルの中のタグのチップのポップオーバーは、項目が取得中に開いても、出た項目へフォーカスが移る（Tab が項目を順に進む）", async () => {
    renderLibrary({
      query: query({ tags: { all: [{ kind: "tag", tag: "cv/霧島レイ" as never }], none: [] } }),
    });
    const dialog = await openModal();

    await userEvent.click(
      within(dialog).getByRole("button", { name: /同じ prefix のタグへ置き換える/ }),
    );

    const first = await screen.findByRole("button", { name: /cv\/ で始まるタグすべて/ });
    await waitFor(() => expect(first).toHaveFocus());
  });
});

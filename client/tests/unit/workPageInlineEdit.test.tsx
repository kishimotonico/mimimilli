// 作品ページのその場の編集。fetch 境界をモックし、編集フック・mutation・トーストを通して確かめる。
import { createElement, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UrlEntry, Work, WorkEditSnapshot } from "@mimimilli/shared";
import { WorkPage } from "../../src/features/library/ui/preview/WorkPage";
import {
  SAVING_BUSY_MESSAGE,
  SOURCE_CHANGED_MESSAGE,
} from "../../src/features/library/ui/preview/useWorkPageEditor";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import WorkPageView from "../../src/features/library/ui/WorkPageView";
import { Provider as JotaiProvider, createStore } from "jotai";
import { seedAppMode } from "../helpers/route";
import { toaster } from "../../src/shared/ui/toaster";
import { workDetailQueryOptions } from "../../src/entities/work/workDetailQueryOptions";
import { SOURCE_MUTATION_TRANSPORT_MESSAGE } from "../../src/entities/work/sourceMutation";
import { SETTINGS_QUERY_KEYS } from "../../src/entities/settings/queryKeys";
import { apiError, apiResponse, mockApi, type ApiMock, type ApiRoutes } from "../helpers/api";
import {
  buildResolvedPlaylist,
  buildSettings,
  buildTagPrefix,
  buildWork,
  buildWorkEditSnapshotOf,
  buildWorkSourceMutationResult,
} from "../helpers/builders";
import { nts } from "../helpers/tag";
import { toastRequests } from "../helpers/toasts";

vi.mock("../../src/entities/player/model/usePlayWork", () => ({
  usePlayWork: () => ({ playWork: vi.fn(), resumeWork: vi.fn() }),
}));
vi.mock("../../src/entities/player/model/usePlayerActions", () => ({
  usePlayerActions: () => ({ playFile: vi.fn(), togglePlay: vi.fn() }),
}));
vi.mock("../../src/features/library/ui/preview/WorkTrackList", () => ({
  WorkTrackList: () => <div data-testid="track-list" />,
}));
vi.mock("../../src/features/library/ui/preview/WorkStatusWarnings", () => ({
  WorkStatusWarnings: () => null,
}));
vi.mock("../../src/features/library/model/useLibraryNavigation", () => ({
  useLibraryNavigation: () => ({ foldersStatus: "loading", clickTag: vi.fn() }),
}));
vi.mock("../../src/features/library/model/useLibraryQueries", () => ({
  useLibraryBookmarkMutation: () => ({ isPending: false, error: null, reset: vi.fn() }),
}));

const official: UrlEntry = { label: "公式", url: "https://example.com/official" };

function makeWork(): Work {
  const playlist = buildResolvedPlaylist(1, ["track"]);
  return buildWork({
    id: "w1",
    title: "元のタイトル",
    physicalPath: "/lib/w1",
    tags: nts(["癒し", "cv/天音かなで"]),
    urls: [official],
    totalDurationSec: 60,
    defaultPlaylistId: playlist.id,
    playlists: [playlist],
  });
}

let api: ApiMock;
let source: WorkEditSnapshot;
let revision: number;

function commit(next: Partial<WorkEditSnapshot>) {
  revision += 1;
  source = { ...source, ...next, sourceRevision: `rev-${revision}` };
  return apiResponse(buildWorkSourceMutationResult(source));
}

function installApi(overrides: ApiRoutes = {}) {
  revision = 1;
  source = buildWorkEditSnapshotOf(makeWork(), "rev-1");
  api = mockApi({
    "GET /api/works/:id/source": () => source,
    "PATCH /api/works/:id": ({ body }) => {
      const patch = body as {
        sourceRevision: string;
        title?: string;
        tags?: WorkEditSnapshot["tags"];
        urls?: UrlEntry[];
      };
      if (patch.sourceRevision !== source.sourceRevision) {
        return apiError(409, "source_changed", "changed");
      }
      return commit({
        ...(patch.title !== undefined && { title: patch.title }),
        ...(patch.tags !== undefined && { tags: patch.tags }),
        ...(patch.urls !== undefined && { urls: patch.urls }),
      });
    },
    "PUT /api/works/:id/tags/:tag": ({ params }) =>
      commit({ tags: [...source.tags, ...nts([params.tag!])] }),
    "DELETE /api/works/:id/tags/:tag": ({ params }) =>
      commit({ tags: source.tags.filter((tag) => tag !== params.tag) }),
    "GET /api/works/:id": makeWork(),
    "GET /api/tags": ["癒し", "睡眠用"],
    "GET /api/tag-prefixes": [buildTagPrefix({ prefix: "cv", protected: true })],
    "PATCH /api/works/:id/bookmark": { bookmarked: true },
    "GET /api/settings": buildSettings({ rootFolder: "/lib" }),
    ...overrides,
  });
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(SETTINGS_QUERY_KEYS.all(), buildSettings({ rootFolder: "/lib" }));
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  render(
    <WorkPage
      work={makeWork()}
      playingTrackIndex={null}
      bookmarkMutation={
        {
          isPending: false,
          error: null,
          reset: vi.fn(),
          mutate: vi.fn(),
          mutateAsync: vi.fn(),
        } as unknown as React.ComponentProps<typeof WorkPage>["bookmarkMutation"]
      }
      deleteMutation={
        { isPending: false, mutateAsync: vi.fn() } as unknown as React.ComponentProps<
          typeof WorkPage
        >["deleteMutation"]
      }
      prepareUnregister={() => () => {}}
      onTagClick={vi.fn()}
    />,
    { wrapper },
  );
  return queryClient;
}

async function undoToast(message: string) {
  let found: ReturnType<typeof toastRequests>[number] | undefined;
  await waitFor(() => {
    found = toastRequests().find((toast) => toast.message === message);
    expect(found?.actionLabel).toBe("元に戻す");
  });
  return found!;
}

async function openTitleInput() {
  const pen = screen.getByRole("button", { name: "タイトルを変更" });
  await waitFor(() => expect(pen).toBeEnabled());
  await userEvent.click(pen);
  return screen.getByRole("textbox", { name: "タイトル" });
}

beforeEach(() => installApi());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("作品ページのタグ", () => {
  it("＋の候補を選ぶと即時に追加され、元に戻すで外す", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "タグを追加" }));
    await userEvent.type(screen.getByRole("combobox"), "睡");
    await userEvent.click(screen.getByRole("option", { name: /睡眠用/ }));

    await waitFor(() => expect(api.requestsTo("PUT /api/works/:id/tags/:tag")).toHaveLength(1));
    const toast = await undoToast("タグ「睡眠用」を追加しました");
    act(() => toast.onAction?.());
    await waitFor(() => expect(api.requestsTo("DELETE /api/works/:id/tags/:tag")).toHaveLength(1));
    expect(api.requestsTo("DELETE /api/works/:id/tags/:tag")[0]!.params.tag).toBe("睡眠用");
  });

  it("チップの × で即時に外れ、フォーカスは ＋ へ移り、元に戻すで元の位置へ付け直す", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "タグ「癒し」を外す" }));

    await waitFor(() => expect(api.requestsTo("DELETE /api/works/:id/tags/:tag")).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "タグを追加" })).toHaveFocus());
    const toast = await undoToast("タグ「癒し」を外しました");
    act(() => toast.onAction?.());
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1));
    expect(api.requestsTo("PATCH /api/works/:id")[0]!.body).toEqual({
      sourceRevision: "rev-2",
      tags: nts(["癒し", "cv/天音かなで"]),
    });
    expect(api.requestsTo("PUT /api/works/:id/tags/:tag")).toHaveLength(0);
  });

  it("元に戻す前にほかのタグが増えていても、元の前後のタグを手がかりに近い位置へ戻す", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "タグ「癒し」を外す" }));
    const toast = await undoToast("タグ「癒し」を外しました");
    source = { ...source, tags: nts(["睡眠用", "cv/天音かなで"]), sourceRevision: "rev-9" };

    act(() => toast.onAction?.());
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1));
    expect(api.requestsTo("PATCH /api/works/:id")[0]!.body).toEqual({
      sourceRevision: "rev-9",
      tags: nts(["睡眠用", "癒し", "cv/天音かなで"]),
    });
  });

  it("保護タグは確認ダイアログを経て外す。キャンセルなら外さない", async () => {
    renderPage();
    const removeButton = await screen.findByRole("button", { name: "タグ「天音かなで」を外す" });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^タグ「cv\/天音かなで」/ })).toBeInTheDocument(),
    );
    await userEvent.click(removeButton);
    let dialog = await screen.findByRole("alertdialog", { name: "保護タグを外す" });
    await userEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    expect(api.requestsTo("DELETE /api/works/:id/tags/:tag")).toHaveLength(0);

    await userEvent.click(screen.getByRole("button", { name: "タグ「天音かなで」を外す" }));
    dialog = await screen.findByRole("alertdialog", { name: "保護タグを外す" });
    await userEvent.click(within(dialog).getByRole("button", { name: "外す" }));
    await waitFor(() => expect(api.requestsTo("DELETE /api/works/:id/tags/:tag")).toHaveLength(1));
  });

  it("保存に失敗したらエラーのトーストを出す", async () => {
    installApi({
      "DELETE /api/works/:id/tags/:tag": () => apiError(500, "internal", "サーバーで失敗しました"),
    });
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "タグ「癒し」を外す" }));
    await waitFor(() =>
      expect(toastRequests()).toContainEqual(
        expect.objectContaining({ message: "サーバーで失敗しました", variant: "error" }),
      ),
    );
  });

  it("source に既にあるタグの追加は送らず、元に戻すも出さない", async () => {
    renderPage();
    await waitFor(() => expect(api.requestsTo("GET /api/works/:id/source")).toHaveLength(1));
    source = { ...source, tags: [...source.tags, ...nts(["睡眠用"])], sourceRevision: "rev-7" };
    await userEvent.click(screen.getByRole("button", { name: "タグを追加" }));
    await userEvent.type(screen.getByRole("combobox"), "睡");
    await userEvent.click(screen.getByRole("option", { name: /睡眠用/ }));

    await waitFor(() => expect(api.requestsTo("GET /api/works/:id/source")).toHaveLength(2));
    expect(api.requestsTo("PUT /api/works/:id/tags/:tag")).toHaveLength(0);
    expect(toastRequests().some((t) => t.actionLabel === "元に戻す")).toBe(false);
  });

  it("外したタグが他で付け直されていたら、元に戻すは送らず競合を伝える", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "タグ「癒し」を外す" }));
    const toast = await undoToast("タグ「癒し」を外しました");
    source = { ...source, tags: [...source.tags, ...nts(["癒し"])], sourceRevision: "rev-8" };

    act(() => toast.onAction?.());
    await waitFor(() =>
      expect(toastRequests()).toContainEqual(
        expect.objectContaining({ message: "タグが他で変更されたため元に戻せませんでした。" }),
      ),
    );
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(0);
  });

  it("元に戻すが失敗したらエラーを出し、元に戻すをもう一度出す", async () => {
    installApi({ "PATCH /api/works/:id": () => apiError(500, "internal", "戻せません") });
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "タグ「癒し」を外す" }));
    const toast = await undoToast("タグ「癒し」を外しました");
    const create = vi.spyOn(toaster, "create");
    act(() => toast.onAction?.());
    await waitFor(() =>
      expect(toastRequests()).toContainEqual(expect.objectContaining({ message: "戻せません" })),
    );
    await waitFor(() =>
      expect(create.mock.calls.filter(([options]) => options.action)).toHaveLength(1),
    );
    create.mockRestore();
  });

  it("保存中は入口を押せない見た目にして送らず、タイトルの Enter は入力を残して理由を出す", async () => {
    let release: (() => void) | undefined;
    installApi({
      "PATCH /api/works/:id": () =>
        new Promise((resolve) => {
          release = () => resolve(commit({ tags: nts(["癒し", "cv/天音かなで"]) }));
        }),
    });
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "タグ「癒し」を外す" }));
    const toast = await undoToast("タグ「癒し」を外しました");
    const input = await openTitleInput();
    await userEvent.type(input, "!");
    act(() => toast.onAction?.());
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1));

    expect(screen.getByRole("button", { name: "タグを追加" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await userEvent.type(input, "{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(SAVING_BUSY_MESSAGE);
    expect(input).toHaveValue("元のタイトル!");
    expect(input).toHaveFocus();

    const protectedRemove = screen.getByRole("button", { name: "タグ「天音かなで」を外す" });
    expect(protectedRemove).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(protectedRemove);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1);

    act(() => release?.());
    await waitFor(() => expect(protectedRemove).toHaveAttribute("aria-disabled", "false"));
  });
});

describe("作品ページの切り替え", () => {
  it("別の作品へ移ると、前の作品の元に戻すのトーストを閉じる", async () => {
    installApi({
      "GET /api/works/:id": ({ params }) => ({ ...makeWork(), id: params.id!, title: params.id! }),
    });
    const store = createStore();
    seedAppMode(store, { workPage: "w1" });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(SETTINGS_QUERY_KEYS.all(), buildSettings({ rootFolder: "/lib" }));
    // 読み込み中の表示を挟むとそれだけで作品ページが外れるので、移る先は読み込み済みにしておく
    queryClient.setQueryData(workDetailQueryOptions("w2").queryKey, {
      ...makeWork(),
      id: "w2",
      title: "w2",
    });
    render(
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>
          <WorkPageView />
        </JotaiProvider>
      </QueryClientProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "タグ「癒し」を外す" }));
    await undoToast("タグ「癒し」を外しました");

    act(() => seedAppMode(store, { workPage: "w2" }));
    expect(await screen.findByRole("heading", { name: "w2" })).toBeInTheDocument();
    expect(toastRequests()).toHaveLength(0);
  });
});

describe("作品ページの保存の完了", () => {
  /** 作品の詳細を読み込んだあと、詳細の取得を止められる作品ページ */
  async function renderPageWithSlowDetail() {
    let hangDetail = false;
    installApi({
      "GET /api/works/:id": () => (hangDetail ? new Promise(() => {}) : makeWork()),
    });
    const store = createStore();
    seedAppMode(store, { workPage: "w1" });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(SETTINGS_QUERY_KEYS.all(), buildSettings({ rootFolder: "/lib" }));
    render(
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>
          <WorkPageView />
        </JotaiProvider>
      </QueryClientProvider>,
    );
    await screen.findByRole("heading", { name: "元のタイトル" });
    hangDetail = true;
  }

  it("詳細の取り直しを待たず、新しいタイトル・タグを出し、続けて別の編集を始められる", async () => {
    await renderPageWithSlowDetail();

    const input = await openTitleInput();
    await userEvent.type(input, "!{Enter}");
    expect(await screen.findByRole("heading", { name: "元のタイトル!" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "タグ「癒し」を外す" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "タグ「癒し」を外す" })).toBeNull(),
    );
    expect(api.requestsTo("DELETE /api/works/:id/tags/:tag")).toHaveLength(1);
  });

  it("保存が失敗したときも詳細の取り直しを待たず、すぐ失敗が返って保存中が解ける", async () => {
    await renderPageWithSlowDetail();
    const input = await openTitleInput();
    revision = 5;
    source = { ...source, sourceRevision: "rev-5" };

    await userEvent.type(input, "!{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(SOURCE_CHANGED_MESSAGE);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "タグを追加" })).not.toHaveAttribute(
        "aria-disabled",
        "true",
      ),
    );
  });
});

describe("作品ページのタイトル", () => {
  it("Enter で source の revision を基準に保存し、元に戻すで前の値へ戻す", async () => {
    renderPage();
    const input = await openTitleInput();
    await userEvent.clear(input);
    await userEvent.type(input, "新しいタイトル{Enter}");

    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1));
    expect(api.requestsTo("PATCH /api/works/:id")[0]!.body).toEqual({
      sourceRevision: "rev-1",
      title: "新しいタイトル",
    });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "タイトル" })).toBeNull());
    expect(screen.getByRole("button", { name: "タイトルを変更" })).toHaveFocus();

    const toast = await undoToast("タイトルを変更しました");
    act(() => toast.onAction?.());
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(2));
    expect(api.requestsTo("PATCH /api/works/:id")[1]!.body).toEqual({
      sourceRevision: "rev-2",
      title: "元のタイトル",
    });
  });

  it("入力を開いている間に他でタイトルが変わったら、変更なしは閉じるだけ、変更ありは競合を出す", async () => {
    const queryClient = renderPage();
    const changeElsewhere = async (title: string) => {
      source = { ...source, title, sourceRevision: `rev-${(revision += 1)}` };
      await act(() => queryClient.refetchQueries({ queryKey: WORK_QUERY_KEYS.source("w1") }));
    };

    let input = await openTitleInput();
    await changeElsewhere("スキャンで変わった");
    fireEvent.blur(input);
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "タイトル" })).toBeNull());
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(0);

    input = await openTitleInput();
    await userEvent.clear(input);
    await userEvent.type(input, "自分のタイトル");
    await changeElsewhere("DLsiteで変わった");
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(SOURCE_CHANGED_MESSAGE);
    expect(input).toHaveValue("自分のタイトル");
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(0);

    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1));
    expect(api.requestsTo("PATCH /api/works/:id")[0]!.body).toEqual({
      sourceRevision: "rev-3",
      title: "自分のタイトル",
    });
  });

  it("元に戻す前に他でタイトルが変わっていたら上書きせず、元に戻すも出し直さない", async () => {
    const queryClient = renderPage();
    const input = await openTitleInput();
    await userEvent.type(input, "!{Enter}");
    const toast = await undoToast("タイトルを変更しました");
    source = { ...source, title: "スキャンで変わった", sourceRevision: "rev-9" };
    await act(() => queryClient.refetchQueries({ queryKey: WORK_QUERY_KEYS.source("w1") }));

    const create = vi.spyOn(toaster, "create");
    act(() => toast.onAction?.());
    await waitFor(() =>
      expect(toastRequests()).toContainEqual(
        expect.objectContaining({ message: "タイトルが他で変更されたため元に戻せませんでした。" }),
      ),
    );
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1);
    expect(create.mock.calls.filter(([options]) => options.action)).toHaveLength(0);
    create.mockRestore();
  });

  it("空・空白だけは保存せず閉じ、前後の空白は取って保存し、改行は空白1つにする", async () => {
    renderPage();
    for (const draft of ["", "   "]) {
      const input = await openTitleInput();
      await userEvent.clear(input);
      if (draft) await userEvent.type(input, draft);
      fireEvent.blur(input);
      await waitFor(() => expect(screen.queryByRole("textbox", { name: "タイトル" })).toBeNull());
    }
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(0);

    const input = await openTitleInput();
    fireEvent.change(input, { target: { value: "  一行目\n二行目  " } });
    expect(input).toHaveValue("  一行目 二行目  ");
    await userEvent.type(input, "{Enter}");
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1));
    expect(api.requestsTo("PATCH /api/works/:id")[0]!.body).toMatchObject({
      title: "一行目 二行目",
    });
  });

  it("途中へ改行を含む文字を貼ると、改行は空白になり、カーソルは貼った文字の直後に残る", async () => {
    renderPage();
    const input = (await openTitleInput()) as HTMLTextAreaElement;
    input.setSelectionRange(2, 2);
    await userEvent.paste("A\nB");
    expect(input).toHaveValue("元のA Bタイトル");
    expect(input.selectionStart).toBe(5);

    // 値が変わらない貼り付け（空白を選んで改行を貼る）のあとも、次の入力はカーソルの位置に入る
    await userEvent.type(input, " ");
    input.setSelectionRange(input.value.length - 1, input.value.length);
    await userEvent.paste("\n");
    await userEvent.type(input, "X");
    expect(input).toHaveValue("元のA Bタイトル X");
    expect(input.selectionStart).toBe(input.value.length);
  });

  it("保存中に元に戻すを押すと保存中の案内を出して元に戻すを出し直し、保存後に押すと戻る", async () => {
    let release: (() => void) | undefined;
    installApi({
      "PATCH /api/works/:id": ({ body }) => {
        const patch = body as { title?: string; tags?: WorkEditSnapshot["tags"] };
        if (patch.title === undefined) return commit({ tags: patch.tags });
        return new Promise((resolve) => {
          release = () => resolve(commit({ title: patch.title }));
        });
      },
    });
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "タグ「癒し」を外す" }));
    const tagUndo = await undoToast("タグ「癒し」を外しました");
    const input = await openTitleInput();
    await userEvent.type(input, "!{Enter}");
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1));

    act(() => tagUndo.onAction?.());
    await waitFor(() =>
      expect(toastRequests()).toContainEqual(
        expect.objectContaining({ message: SAVING_BUSY_MESSAGE, variant: "error" }),
      ),
    );
    const reoffered = await undoToast("タグ「癒し」を外しました");
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1);

    act(() => release?.());
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "タイトル" })).toBeNull());
    act(() => reoffered.onAction?.());
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(2));
    expect(api.requestsTo("PATCH /api/works/:id")[1]!.body).toMatchObject({
      tags: nts(["癒し", "cv/天音かなで"]),
    });
  });

  it("保存中に作品ページを離れると、成功なら元に戻すを出さず、失敗・編集を止めた理由はエラーのトーストを残す", async () => {
    const failures = [
      apiError(500, "internal", "書き込めませんでした"),
      apiError(409, "conflict", "同じ ID の作品があります"),
    ];
    for (const failure of [null, ...failures]) {
      let release: (() => void) | undefined;
      installApi({
        "PATCH /api/works/:id": ({ body }) =>
          new Promise((resolve) => {
            release = () =>
              resolve(failure ?? commit({ title: (body as { title: string }).title }));
          }),
      });
      const messages = toastRequests().length;
      renderPage();
      const input = await openTitleInput();
      await userEvent.type(input, "!{Enter}");
      await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1));
      cleanup();
      const create = vi.spyOn(toaster, "create");
      await act(async () => {
        release?.();
        await new Promise((resolve) => setTimeout(resolve, 20));
      });

      expect(create.mock.calls.filter(([options]) => options.action)).toHaveLength(0);
      expect(toastRequests()).toHaveLength(failure ? messages + 1 : messages);
      create.mockRestore();
    }
    expect(toastRequests().map((toast) => toast.message)).toEqual(
      expect.arrayContaining(["書き込めませんでした", "同じ ID の作品があります"]),
    );
  });

  it("ほかの保存が通信中に離脱して確定した編集が受け付けられなかったら、保存中の案内をトーストで出す", async () => {
    installApi({ "DELETE /api/works/:id/tags/:tag": () => new Promise(() => {}) });
    renderPage();
    const input = await openTitleInput();
    await userEvent.type(input, "!");
    fireEvent.click(screen.getByRole("button", { name: "タグ「癒し」を外す" }));
    await waitFor(() => expect(api.requestsTo("DELETE /api/works/:id/tags/:tag")).toHaveLength(1));
    fireEvent.blur(input);
    cleanup();

    await waitFor(() =>
      expect(toastRequests()).toContainEqual(
        expect.objectContaining({ message: SAVING_BUSY_MESSAGE, variant: "error" }),
      ),
    );
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(0);
  });

  it("元に戻す前に別の項目（タグ）だけが他で変わっていても、タイトルは戻る", async () => {
    renderPage();
    const input = await openTitleInput();
    await userEvent.type(input, "!{Enter}");
    const toast = await undoToast("タイトルを変更しました");
    source = { ...source, tags: nts(["睡眠用"]), sourceRevision: "rev-9" };

    act(() => toast.onAction?.());
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(2));
    expect(api.requestsTo("PATCH /api/works/:id")[1]!.body).toEqual({
      sourceRevision: "rev-9",
      title: "元のタイトル",
    });
  });

  it("フォーカスが外れると保存し、変わっていなければ保存しない", async () => {
    renderPage();
    let input = await openTitleInput();
    fireEvent.blur(input);
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "タイトル" })).toBeNull());
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(0);

    input = await openTitleInput();
    await userEvent.type(input, "!");
    fireEvent.blur(input);
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1));
  });

  it("Esc で取り消し、IME 変換中の Enter・Esc では確定も取り消しもしない", async () => {
    renderPage();
    const input = await openTitleInput();
    await userEvent.type(input, "へんかん");
    fireEvent.keyDown(input, { key: "Enter", isComposing: true, keyCode: 229 });
    fireEvent.keyDown(input, { key: "Escape", isComposing: true, keyCode: 229 });
    expect(screen.getByRole("textbox", { name: "タイトル" })).toHaveValue("元のタイトルへんかん");
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(0);

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "タイトル" })).toBeNull();
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(0);
  });

  it("保存に失敗したら入力を残してエラーを出し、入力へフォーカスを戻す", async () => {
    installApi({ "PATCH /api/works/:id": () => apiError(500, "internal", "書き込めませんでした") });
    renderPage();
    const input = await openTitleInput();
    await userEvent.type(input, "!{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("書き込めませんでした");
    expect(input).toHaveValue("元のタイトル!");
    expect(input).toHaveFocus();
  });

  it("409 では入力を残して最新の source を取り直し、もう一度の保存は新しい revision で通る", async () => {
    renderPage();
    const input = await openTitleInput();
    revision = 5;
    source = { ...source, sourceRevision: "rev-5" };
    await userEvent.type(input, "!{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(SOURCE_CHANGED_MESSAGE);
    await waitFor(() => expect(api.requestsTo("GET /api/works/:id/source")).toHaveLength(2));

    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "タイトル" })).toBeNull());
    expect(api.requestsTo("PATCH /api/works/:id").at(-1)!.body).toMatchObject({
      sourceRevision: "rev-5",
    });
  });

  it("通信が切れたら結果不明の文言を出し、入力を残す", async () => {
    installApi({
      "PATCH /api/works/:id": () => {
        throw new TypeError("Failed to fetch");
      },
    });
    renderPage();
    const input = await openTitleInput();
    await userEvent.type(input, "!{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(SOURCE_MUTATION_TRANSPORT_MESSAGE);
    expect(input).toHaveValue("元のタイトル!");
  });

  it("一覧への反映が保留でも保存は成功として扱い、反映の案内を出す", async () => {
    installApi({
      "PATCH /api/works/:id": ({ body }) => {
        source = { ...source, title: (body as { title: string }).title, sourceRevision: "rev-2" };
        return apiResponse(
          buildWorkSourceMutationResult(source, { status: "pending", reason: "error" }),
        );
      },
    });
    renderPage();
    const input = await openTitleInput();
    await userEvent.type(input, "!{Enter}");
    await undoToast("タイトルを変更しました");
    expect(screen.queryByRole("textbox", { name: "タイトル" })).toBeNull();
    expect(screen.getByText(/一覧への反映に失敗しました/)).toBeInTheDocument();
  });

  it("正本が壊れていて保存できないときは編集の入口を止めて理由を出す", async () => {
    // 保存の時点で壊れたので、取り直しの読み込みも同じ理由で失敗する
    let broken = false;
    const parseError = () => apiError(422, "parse_error", "mimimilli.json が壊れています");
    installApi({
      "GET /api/works/:id/source": () => (broken ? parseError() : source),
      "PATCH /api/works/:id": () => {
        broken = true;
        return parseError();
      },
    });
    renderPage();
    const input = await openTitleInput();
    await userEvent.type(input, "!{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("mimimilli.json が壊れています");
    expect(screen.getByRole("button", { name: "タイトルを変更" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "タグを追加" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.queryByRole("button", { name: "タグ「癒し」を外す" })).toBeNull();
  });

  it("保存で止めた編集は、取り直した source を読めたら解く", async () => {
    installApi({
      "PATCH /api/works/:id": () => apiError(409, "conflict", "同じ ID の作品があります"),
    });
    renderPage();
    const input = await openTitleInput();
    await userEvent.type(input, "!{Enter}");
    await waitFor(() => expect(api.requestsTo("GET /api/works/:id/source")).toHaveLength(2));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "タイトルを変更" })).toBeEnabled(),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("source を読めないときも編集を止める", async () => {
    installApi({
      "GET /api/works/:id/source": () => apiError(409, "conflict", "同じ ID の作品があります"),
    });
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("同じ ID の作品があります");
    expect(screen.getByRole("button", { name: "関連URLを追加" })).toBeDisabled();
  });

  it("タイトルの保存が失敗してもブックマークの操作は止まらない", async () => {
    installApi({ "PATCH /api/works/:id": () => apiError(500, "internal", "書き込めませんでした") });
    renderPage();
    const input = await openTitleInput();
    await userEvent.type(input, "!{Enter}");
    await screen.findByRole("alert");
    expect(screen.getByRole("button", { name: "ブックマークに追加" })).toBeEnabled();
  });
});

describe("作品ページの関連URL", () => {
  it("見出し横の ＋ で入力欄が出て、Enter で末尾に追加し、元に戻すで消す", async () => {
    renderPage();
    const add = screen.getByRole("button", { name: "関連URLを追加" });
    await waitFor(() => expect(add).toBeEnabled());
    await userEvent.click(add);
    await userEvent.type(screen.getByRole("textbox", { name: "URLの名前" }), "サークル");
    await userEvent.type(
      screen.getByRole("textbox", { name: "URL" }),
      "https://example.com/c{Enter}",
    );

    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1));
    expect(api.requestsTo("PATCH /api/works/:id")[0]!.body).toEqual({
      sourceRevision: "rev-1",
      urls: [official, { label: "サークル", url: "https://example.com/c" }],
    });
    expect(await screen.findByRole("link", { name: "サークル" })).toBeInTheDocument();
    const toast = await undoToast("関連URLを追加しました");
    act(() => toast.onAction?.());
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(2));
    expect(api.requestsTo("PATCH /api/works/:id")[1]!.body).toMatchObject({ urls: [official] });
  });

  it("名前欄の Enter は URL 欄へ進むだけで、URL 欄で空のまま確定したときだけ理由を出す", async () => {
    renderPage();
    const add = screen.getByRole("button", { name: "関連URLを追加" });
    await waitFor(() => expect(add).toBeEnabled());
    await userEvent.click(add);
    await userEvent.type(screen.getByRole("textbox", { name: "URLの名前" }), "サークル{Enter}");
    expect(screen.getByRole("textbox", { name: "URL" })).toHaveFocus();
    expect(screen.queryByRole("alert")).toBeNull();

    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("URLを入力してください");
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(0);
  });

  it("http(s) 以外は保存せずに理由を出し、Esc で追加中の行ごと消える", async () => {
    renderPage();
    const add = screen.getByRole("button", { name: "関連URLを追加" });
    await waitFor(() => expect(add).toBeEnabled());
    await userEvent.click(add);
    await userEvent.type(
      screen.getByRole("textbox", { name: "URL" }),
      "javascript:alert(1){Enter}",
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("httpまたはhttpsのURLだけ");
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(0);

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "URL" })).toBeNull();
    expect(add).toHaveFocus();
  });

  it("編集していた行そのものが他で変わっていたら、行を閉じてエラーのトーストで知らせる", async () => {
    const queryClient = renderPage();
    const edit = screen.getByRole("button", { name: "「公式」を編集" });
    await waitFor(() => expect(edit).toBeEnabled());
    await userEvent.click(edit);
    await userEvent.type(screen.getByRole("textbox", { name: "URLの名前" }), "!");
    source = {
      ...source,
      urls: [{ label: "公式", url: "https://example.com/moved" }],
      sourceRevision: "rev-9",
    };
    await act(() => queryClient.refetchQueries({ queryKey: WORK_QUERY_KEYS.source("w1") }));

    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "URLの名前" })).toBeNull());
    expect(screen.getByRole("button", { name: "「公式」を編集" })).toHaveFocus();
    expect(toastRequests()).toContainEqual(
      expect.objectContaining({
        message: "関連URLが他で変更されたため保存できませんでした。",
        variant: "error",
      }),
    );
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(0);
  });

  it("キャッシュが古いまま保存して 409 になり、読み直すと編集していた行が無ければ、行を閉じて知らせる", async () => {
    renderPage();
    const edit = screen.getByRole("button", { name: "「公式」を編集" });
    await waitFor(() => expect(edit).toBeEnabled());
    await userEvent.click(edit);
    await userEvent.type(screen.getByRole("textbox", { name: "URLの名前" }), "!");
    source = { ...source, urls: [], sourceRevision: "rev-9" };

    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "URLの名前" })).toBeNull());
    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "関連URLを追加" })).toHaveFocus();
    expect(toastRequests()).toContainEqual(
      expect.objectContaining({
        message: "関連URLが他で変更されたため保存できませんでした。",
        variant: "error",
      }),
    );
  });

  it("行の ✎ で変更し、× で削除して「ラベル」を削除しましたを出す", async () => {
    renderPage();
    const edit = screen.getByRole("button", { name: "「公式」を編集" });
    await waitFor(() => expect(edit).toBeEnabled());
    await userEvent.click(edit);
    const label = screen.getByRole("textbox", { name: "URLの名前" });
    await userEvent.clear(label);
    await userEvent.type(label, "公式サイト{Enter}");
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(1));
    await undoToast("関連URLを変更しました");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "「公式サイト」を編集" })).toHaveFocus(),
    );

    await userEvent.click(screen.getByRole("button", { name: "「公式サイト」を削除" }));
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(2));
    expect(api.requestsTo("PATCH /api/works/:id")[1]!.body).toMatchObject({ urls: [] });
    const toast = await undoToast("「公式サイト」を削除しました");
    act(() => toast.onAction?.());
    await waitFor(() => expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(3));
    expect(api.requestsTo("PATCH /api/works/:id")[2]!.body).toMatchObject({
      urls: [{ label: "公式サイト", url: official.url }],
    });
  });
});

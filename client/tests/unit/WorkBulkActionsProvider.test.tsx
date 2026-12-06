import { act, render } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { appModeAtom } from "../../src/entities/navigation/model/appRouteStore";
import { silenceConsoleError } from "../helpers/console";
import {
  WorkBulkActionsProvider,
  useWorkBulkActions,
  type WorkBulkActions,
} from "../../src/widgets/work-list/ui/WorkBulkActionsProvider";

const mocks = vi.hoisted(() => ({
  bookmark: vi.fn(),
  addTag: vi.fn(),
  removeTag: vi.fn(),
  unregister: vi.fn(),
  toast: { show: vi.fn(), error: vi.fn(), dismiss: vi.fn() },
}));

vi.mock("../../src/entities/navigation/model/appRouteStore", async () => {
  const { atom } = await import("jotai");
  return { appModeAtom: atom("library") };
});
vi.mock("../../src/entities/work/model/workMutations", () => ({
  useBulkBookmarkWorksMutation: () => ({ mutateAsync: mocks.bookmark }),
  useBulkAddWorkTagMutation: () => ({ mutateAsync: mocks.addTag }),
  useBulkRemoveWorkTagMutation: () => ({ mutateAsync: mocks.removeTag }),
  useBulkUnregisterWorksMutation: () => ({ mutateAsync: mocks.unregister }),
}));
vi.mock("../../src/shared/ui/useToast", () => ({ useToast: () => mocks.toast }));

let actions: WorkBulkActions;
function Probe() {
  actions = useWorkBulkActions();
  return null;
}

function setup() {
  const store = createStore();
  render(
    <JotaiProvider store={store}>
      <WorkBulkActionsProvider>
        <Probe />
      </WorkBulkActionsProvider>
    </JotaiProvider>,
  );
  return store;
}

const shown = () =>
  mocks.toast.show.mock.calls[0]![0] as { message: string; onAction?: () => void };

beforeEach(() => {
  vi.clearAllMocks();
  silenceConsoleError((message) => message.includes("元に戻せませんでした"));
});

describe("お気に入りの一括操作", () => {
  it("値が変わった作品だけに、元に戻すで逆の操作を送る", async () => {
    setup();
    mocks.bookmark.mockResolvedValueOnce({ changedIds: ["b"], failedIds: [] });
    await act(() => actions.setBookmark(["a", "b"], true));
    expect(shown().message).toBe("お気に入りに追加しました");

    mocks.bookmark.mockResolvedValueOnce({ changedIds: ["b"], failedIds: [] });
    await act(async () => shown().onAction?.());
    expect(mocks.bookmark).toHaveBeenLastCalledWith({ workIds: ["b"], bookmarked: false });
    expect(mocks.toast.error).not.toHaveBeenCalled();
  });

  it("変わった作品が無ければ元に戻すを出さない", async () => {
    setup();
    mocks.bookmark.mockResolvedValueOnce({ changedIds: [], failedIds: [] });
    await act(() => actions.setBookmark(["a"], true));
    expect(mocks.toast.show).toHaveBeenCalledWith({
      message: "すでにお気に入りです",
      variant: "success",
    });
  });

  it("全件が失敗したら「すでに」を出さず、失敗だけ伝える", async () => {
    setup();
    mocks.bookmark.mockResolvedValueOnce({ changedIds: [], failedIds: ["a", "b"] });
    await act(() => actions.setBookmark(["a", "b"], true));
    expect(mocks.toast.show).not.toHaveBeenCalled();
    expect(mocks.toast.error).toHaveBeenCalledWith("2件は変更できませんでした");
  });

  it("元に戻すの一部失敗と全体の失敗をエラーのトーストで伝える", async () => {
    setup();
    mocks.bookmark.mockResolvedValueOnce({ changedIds: ["a", "b", "c"], failedIds: [] });
    await act(() => actions.setBookmark(["a", "b", "c"], true));
    mocks.bookmark.mockResolvedValueOnce({ changedIds: ["a"], failedIds: ["b", "c"] });
    await act(async () => shown().onAction?.());
    expect(mocks.toast.error).toHaveBeenLastCalledWith("2件は元に戻せませんでした");

    mocks.toast.show.mockClear();
    mocks.bookmark.mockResolvedValueOnce({ changedIds: ["a"], failedIds: [] });
    await act(() => actions.setBookmark(["a"], true));
    mocks.bookmark.mockRejectedValueOnce(new Error("network"));
    await act(async () => shown().onAction?.());
    expect(mocks.toast.error).toHaveBeenLastCalledWith("元に戻せませんでした");
  });

  it("始めてから一度でも一覧を離れたら、戻っていても成功のトーストを出さず、失敗だけ伝える", async () => {
    const store = setup();
    let resolve: (value: unknown) => void = () => {};
    mocks.bookmark.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const pending = actions.setBookmark(["a", "b"], true);
    act(() => store.set(appModeAtom as never, "files"));
    act(() => store.set(appModeAtom as never, "library"));
    await act(async () => {
      resolve({ changedIds: ["a"], failedIds: ["b"] });
      await pending;
    });
    expect(mocks.toast.show).not.toHaveBeenCalled();
    expect(mocks.toast.error).toHaveBeenCalledWith("1件は変更できませんでした");
  });
});

describe("タグの一括付与", () => {
  it("付いた作品だけを元に戻すで外し、件数付きの文言を出す", async () => {
    setup();
    mocks.addTag.mockResolvedValueOnce({
      changedIds: ["a", "b"],
      failedIds: ["c"],
      pendingIds: [],
    });
    await act(() => actions.addTag(["a", "b", "c"], "耳かき"));
    expect(shown().message).toBe("2件に「耳かき」を付けました");
    expect(mocks.toast.error).toHaveBeenCalledWith("1件は付けられませんでした");

    mocks.removeTag.mockResolvedValueOnce({
      changedIds: ["a", "b"],
      failedIds: [],
      pendingIds: [],
    });
    await act(async () => shown().onAction?.());
    expect(mocks.removeTag).toHaveBeenCalledWith({ workIds: ["a", "b"], tag: "耳かき" });
  });

  it("一覧への反映が保留になった作品は件数を添え、元に戻すは付いた作品すべてに効く", async () => {
    setup();
    mocks.addTag.mockResolvedValueOnce({
      changedIds: ["a", "b"],
      failedIds: [],
      pendingIds: ["b"],
    });
    await act(() => actions.addTag(["a", "b"], "耳かき"));
    expect(shown().message).toBe("2件に「耳かき」を付けました。1件は一覧への反映に失敗しました");

    mocks.removeTag.mockResolvedValueOnce({
      changedIds: ["a", "b"],
      failedIds: [],
      pendingIds: ["a"],
    });
    await act(async () => shown().onAction?.());
    expect(mocks.removeTag).toHaveBeenCalledWith({ workIds: ["a", "b"], tag: "耳かき" });
    await vi.waitFor(() =>
      expect(mocks.toast.error).toHaveBeenCalledWith("1件は一覧への反映に失敗しました"),
    );

    mocks.addTag.mockResolvedValueOnce({ changedIds: ["c"], failedIds: [], pendingIds: ["c"] });
    await act(() => actions.addTag(["c"], "耳かき"));
    expect(mocks.toast.show.mock.lastCall?.[0].message).toBe(
      "「耳かき」を付けました。一覧への反映に失敗しました",
    );
  });

  it("離れていたら元に戻すを出さない", async () => {
    const store = setup();
    let resolve: (value: unknown) => void = () => {};
    mocks.addTag.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const pending = actions.addTag(["a"], "x");
    act(() => store.set(appModeAtom as never, "workPage"));
    await act(async () => {
      resolve({ changedIds: ["a"], failedIds: [], pendingIds: [] });
      await pending;
    });
    expect(mocks.toast.show).not.toHaveBeenCalled();
  });
});

describe("Provider が外れたとき", () => {
  it("通知を取り下げ、進行中の操作の成功トーストを出さない", async () => {
    const view = render(
      <JotaiProvider store={createStore()}>
        <WorkBulkActionsProvider>
          <Probe />
        </WorkBulkActionsProvider>
      </JotaiProvider>,
    );
    let resolve: (value: unknown) => void = () => {};
    mocks.bookmark.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const pending = actions.setBookmark(["a"], true);
    mocks.toast.dismiss.mockClear();
    view.unmount();
    expect(mocks.toast.dismiss).toHaveBeenCalled();
    await act(async () => {
      resolve({ changedIds: ["a"], failedIds: [] });
      await pending;
    });
    expect(mocks.toast.show).not.toHaveBeenCalled();
  });

  it("離れたあとのタグ付与は、一覧への反映の失敗をエラーで伝える", async () => {
    const store = setup();
    let resolve: (value: unknown) => void = () => {};
    mocks.addTag.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const pending = actions.addTag(["a", "b"], "x");
    act(() => store.set(appModeAtom as never, "workPage"));
    await act(async () => {
      resolve({ changedIds: ["a", "b"], failedIds: [], pendingIds: ["b"] });
      await pending;
    });
    expect(mocks.toast.show).not.toHaveBeenCalled();
    expect(mocks.toast.error).toHaveBeenCalledWith("1件は一覧への反映に失敗しました");
  });
});

describe("登録解除", () => {
  it("失敗した作品のIDを返し、元に戻すなしで知らせる", async () => {
    setup();
    mocks.unregister.mockResolvedValueOnce({ deletedIds: ["a", "b"], failedIds: ["c"] });
    const result = await act(() => actions.unregister(["a", "b", "c"]));
    expect(result).toEqual({ failedIds: ["c"] });
    expect(shown().message).toBe("2件を登録解除しました");
    expect(mocks.toast.show.mock.calls[0]![0]).not.toHaveProperty("actionLabel");
    expect(mocks.toast.error).toHaveBeenCalledWith("1件は登録解除できませんでした");
  });
});

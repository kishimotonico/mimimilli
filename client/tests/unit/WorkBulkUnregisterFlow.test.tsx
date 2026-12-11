// 一覧・選択・フォーカス移動を差し替え、確認フローの分岐（失敗した作品の寄せ先・完了の通知）だけを見る。実の一覧と選択を通す検査は WorkListPane・WorkBulkActions 側が持つ
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider, createStore } from "jotai";
import type { ComponentProps, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LibraryResultsPane from "../../src/features/library/ui/LibraryResultsPane";
import WorkBulkUnregisterFlow from "../../src/features/library/ui/WorkBulkUnregisterFlow";
import { useUnregisterAftermath } from "../../src/features/library/ui/useUnregisterAftermath";
import type { WorkResultsProps } from "../../src/widgets/work-list/ui/workResultsProps";
import { buildWorkListItem } from "../helpers/builders";
import { buildNavActions, buildReadyState, buildWorksView } from "./fixtures/libraryNav";
import { LibraryNavigationStub } from "./fixtures/LibraryNavigationStub";
import { mockApi } from "../helpers/api";
import { createTestQueryClient } from "../helpers/render";

const mocks = vi.hoisted(() => ({
  unregister: vi.fn(),
  moveCursorTo: vi.fn(),
  focusListAfterRemoval: vi.fn(),
  focusListAfterFailedRemoval: vi.fn(),
}));

vi.mock("../../src/widgets/work-list/ui/WorkBulkActionsProvider", () => ({
  useWorkBulkActions: () => ({ unregister: mocks.unregister }),
}));
vi.mock("../../src/entities/library/model/useWorkSelection", () => ({
  useWorkSelection: () => ({ moveCursorTo: mocks.moveCursorTo }),
}));
vi.mock(import("../../src/widgets/work-list/ui/focusListEntry"), () => ({
  focusListAfterRemoval: mocks.focusListAfterRemoval,
  focusListAfterFailedRemoval: mocks.focusListAfterFailedRemoval,
}));
vi.mock("../../src/entities/library/model/navigationActions", async () => {
  const { atom } = await import("jotai");
  return { deselectUnregisteredWorkAtom: atom(null, () => {}) };
});

function StubResults({ unregister, label }: WorkResultsProps & { label: string }) {
  return (
    <button type="button" onClick={() => unregister.start(["a", "b"])}>
      {label}
    </button>
  );
}
vi.mock(import("../../src/widgets/work-list/ui/WorkGrid"), () => ({
  default: (props: WorkResultsProps) => <StubResults {...props} label="grid" />,
}));
vi.mock(import("../../src/widgets/work-list/ui/WorkListPane"), () => ({
  default: (props: WorkResultsProps) => <StubResults {...props} label="list" />,
}));

const view = buildWorksView();
const works = ["a", "b", "c", "d"].map((id) => buildWorkListItem({ id, title: id }));

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={createTestQueryClient()}>
      <JotaiProvider store={createStore()}>
        <LibraryNavigationStub state={buildReadyState()} actions={buildNavActions()}>
          {children}
        </LibraryNavigationStub>
      </JotaiProvider>
    </QueryClientProvider>
  );
}

let playlistCount = 0;
beforeEach(() => {
  vi.clearAllMocks();
  playlistCount = 0;
  mockApi({ "POST /api/playlists/containing": () => ({ playlistCount }) });
});

describe("WorkBulkUnregisterFlow", () => {
  it("確認の本文は、作品がプレイリストに入っているときだけ「プレイリストからも外れます」を書く", async () => {
    playlistCount = 2;
    render(<WorkBulkUnregisterFlow ids={["a"]} view={view} works={works} onDone={vi.fn()} />, {
      wrapper,
    });
    expect(await screen.findByText(/プレイリストからも外れます/)).toBeInTheDocument();
  });

  it("入っていなければ書かない", async () => {
    render(<WorkBulkUnregisterFlow ids={["a"]} view={view} works={works} onDone={vi.fn()} />, {
      wrapper,
    });
    expect(await screen.findByText(/ユーザーデータも消えます/)).toBeInTheDocument();
    expect(screen.queryByText(/プレイリスト/)).not.toBeInTheDocument();
  });

  it("一部が失敗したら、カーソルとフォーカスを失敗した作品の先頭（選択の並び順）へ寄せる", async () => {
    mocks.unregister.mockResolvedValueOnce({ failedIds: ["c", "a"] });
    const onDone = vi.fn();
    render(
      <WorkBulkUnregisterFlow ids={["a", "b", "c"]} view={view} works={works} onDone={onDone} />,
      { wrapper },
    );
    await userEvent.click(await screen.findByRole("button", { name: "登録解除" }));

    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(mocks.moveCursorTo).toHaveBeenCalledWith("a");
    expect(mocks.focusListAfterFailedRemoval).toHaveBeenCalledWith("a", false);
    expect(mocks.focusListAfterRemoval).not.toHaveBeenCalled();
  });

  it("失敗が無ければ選択を触らず、フォーカスは隣の作品に任せる", async () => {
    mocks.unregister.mockResolvedValueOnce({ failedIds: [] });
    const onDone = vi.fn();
    render(<WorkBulkUnregisterFlow ids={["a"]} view={view} works={works} onDone={onDone} />, {
      wrapper,
    });
    await userEvent.click(await screen.findByRole("button", { name: "登録解除" }));

    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(mocks.moveCursorTo).not.toHaveBeenCalled();
    expect(mocks.focusListAfterRemoval).toHaveBeenCalledWith(null, false, ["a"]);
    expect(mocks.focusListAfterFailedRemoval).not.toHaveBeenCalled();
  });
});

describe("LibraryResultsPane の登録解除", () => {
  const paneProps = (showGrid: boolean): ComponentProps<typeof LibraryResultsPane> => ({
    view,
    result: {
      works,
      hasNextPage: false,
      worksTotal: works.length,
      worksStats: { trackCount: 0, durationSec: 0 },
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
      refetchWorks: vi.fn(),
    },
    worksQueryKey: "k",
    isPending: false,
    showGrid,
    dockedBarActive: false,
    isErrorRow: false,
    missingWorksCount: 0,
    onTagClick: vi.fn(),
    workIds: { data: undefined, fetchAll: vi.fn() },
  });

  it("処理中にリスト・グリッドを切り替えても、やり直しを受けず、終わったら後始末をする", async () => {
    const user = userEvent.setup();
    let finish: (value: { failedIds: string[] }) => void = () => {};
    mocks.unregister.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const { rerender } = render(<LibraryResultsPane {...paneProps(false)} />, { wrapper });

    await user.click(screen.getByRole("button", { name: "list" }));
    await user.click(await screen.findByRole("button", { name: "登録解除" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "登録解除" })).toBeNull());
    rerender(<LibraryResultsPane {...paneProps(true)} />);
    await user.click(screen.getByRole("button", { name: "grid" }));
    expect(screen.queryByRole("button", { name: "登録解除" })).toBeNull();

    await act(async () => finish({ failedIds: ["b"] }));
    expect(mocks.unregister).toHaveBeenCalledTimes(1);
    expect(mocks.moveCursorTo).toHaveBeenCalledWith("b");
    expect(mocks.focusListAfterFailedRemoval).toHaveBeenCalledWith("b", false);

    await user.click(screen.getByRole("button", { name: "grid" }));
    expect(await screen.findByRole("button", { name: "登録解除" })).toBeInTheDocument();
  });
});

describe("useUnregisterAftermath", () => {
  it("失敗した作品があればその先頭を、無ければ隣の作品をフォーカスの移し先にする", () => {
    const { result } = renderHook(() => useUnregisterAftermath(null), { wrapper });
    act(() => result.current(["a", "b"])(["a"], ["b"]));
    expect(mocks.focusListAfterFailedRemoval).toHaveBeenLastCalledWith("b", false);
    act(() => result.current(["a", "b"])(["a", "b"]));
    expect(mocks.focusListAfterRemoval).toHaveBeenLastCalledWith(null, false, ["a", "b"]);
  });
});

// WorkPage が playingTrackIndex/isPlaybackActive から isLoaded/isPlaying を
// 正しく導出し、WorkPlayButton へ伝えていることと、登録解除・フォルダーの配線を
// 確認する。重いサブコンポーネント（タグ・トラック一覧等）はモック化する。
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Work, WorkEditSnapshot } from "@mimimilli/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WorkPage } from "../../src/features/library/ui/preview/WorkPage";
import { buildWork, buildWorkEditSnapshotOf, testUuid } from "../helpers/builders";
import { toastRequests } from "../helpers/toasts";

const { playWork, resumeWork, togglePlay, rootState } = vi.hoisted(() => ({
  playWork: vi.fn(),
  resumeWork: vi.fn(),
  togglePlay: vi.fn(),
  rootState: { folder: "/library", snapshot: null as WorkEditSnapshot | null },
}));

vi.mock("../../src/entities/player/model/usePlayWork", () => ({
  usePlayWork: () => ({ playWork, resumeWork }),
}));
vi.mock("../../src/entities/player/model/usePlayerActions", () => ({
  usePlayerActions: () => ({ playFile: vi.fn(), togglePlay }),
}));

vi.mock("../../src/features/library/ui/preview/useWorkPlayHistoryClear", () => ({
  useWorkPlayHistoryClear: (_work: Work, isLoaded: boolean) => ({
    canClear: !isLoaded,
    clear: vi.fn(),
  }),
}));
vi.mock("../../src/features/library/ui/preview/WorkTags", () => ({
  WorkTags: () => <div data-testid="tags" />,
}));
vi.mock("../../src/features/library/ui/preview/WorkTrackList", () => ({
  WorkTrackList: ({ onPlay }: { onPlay: (trackIndex: number) => void }) => (
    <button type="button" data-testid="track-list" onClick={() => onPlay(2)}>
      トラック
    </button>
  ),
}));
vi.mock("../../src/features/library/ui/preview/WorkInfoPanel", () => ({
  WorkInfoPanel: () => null,
}));
vi.mock("../../src/features/library/ui/preview/WorkStatusWarnings", () => ({
  WorkStatusWarnings: () => null,
}));
vi.mock("../../src/entities/settings/useSettingsQuery", () => ({
  useRootFolder: () => rootState.folder,
  useRootFolderOrNull: () => rootState.folder,
}));
vi.mock("../../src/features/library/ui/preview/useWorkPageEditor", () => ({
  useWorkPageEditor: (work: Work) => ({
    snapshot: rootState.snapshot,
    blockedMessage: null,
    canEditSource: false,
    projection: null,
    urls: work.urls,
    tags: {},
    saveTitle: vi.fn(),
    saveUrl: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  rootState.folder = "/library";
  rootState.snapshot = null;
});

const playlistId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const trackId1 = testUuid(1);
const trackId2 = testUuid(2);

function makeWork(overrides: Partial<Work> = {}): Work {
  return buildWork({
    id: "w1",
    physicalPath: "/library/w1",
    totalDurationSec: 200,
    addedAt: "2025-01-01T00:00:00.000Z",
    defaultPlaylistId: playlistId,
    playlists: [
      {
        id: playlistId,
        name: "default",
        tracks: [
          { id: trackId1, title: "1", file: "1.mp3", durationSec: 100, durationKind: "resolved" },
          { id: trackId2, title: "2", file: "2.mp3", durationSec: 100, durationKind: "resolved" },
        ],
      },
    ],
    ...overrides,
  });
}

function makeBookmarkMutationStub() {
  return {
    isPending: false,
    error: null,
    reset: vi.fn(),
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
  } as unknown as React.ComponentProps<typeof WorkPage>["bookmarkMutation"];
}

function makeDeleteMutationStub(
  overrides: Partial<{ mutateAsync: ReturnType<typeof vi.fn> }> = {},
) {
  return {
    isPending: false,
    error: null,
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    ...overrides,
  } as unknown as React.ComponentProps<typeof WorkPage>["deleteMutation"];
}

function renderDetail(props: Partial<React.ComponentProps<typeof WorkPage>> = {}) {
  return render(
    <WorkPage
      work={makeWork()}
      playingTrackIndex={null}
      isPlaybackActive={false}
      bookmarkMutation={makeBookmarkMutationStub()}
      deleteMutation={makeDeleteMutationStub()}
      prepareUnregister={() => () => {}}
      onTagClick={vi.fn()}
      {...props}
    />,
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
      ),
    },
  );
}

describe("WorkPage: 再生ボタンの状態導出", () => {
  it("履歴なし・非ロード（playingTrackIndex=null）: 「最初から再生」", () => {
    renderDetail({ work: makeWork({ resume: null }), playingTrackIndex: null });
    expect(screen.getByRole("button", { name: "最初から再生" })).toBeInTheDocument();
  });

  it("履歴あり・非ロード: 「続きから再生」", () => {
    const work = makeWork({ resume: { playlistId, trackId: trackId1, offsetSec: 30 } });
    renderDetail({ work, playingTrackIndex: null });
    expect(screen.getByRole("button", { name: "続きから再生" })).toBeInTheDocument();
  });

  it("playingTrackIndexが非null かつ isPlaybackActive=true: 「一時停止」（再生中）", () => {
    renderDetail({ playingTrackIndex: 0, isPlaybackActive: true });
    expect(screen.getByRole("button", { name: "一時停止" })).toBeInTheDocument();
  });

  it("playingTrackIndexが非null だが isPlaybackActive=false: 「再生を再開」（一時停止中、ロード済み）", () => {
    renderDetail({ playingTrackIndex: 0, isPlaybackActive: false });
    expect(screen.getByRole("button", { name: "再生を再開" })).toBeInTheDocument();
  });

  it("履歴があるときだけカバーに進捗バーを表示する（role=progressbar）", () => {
    const withResume = makeWork({ resume: { playlistId, trackId: trackId1, offsetSec: 50 } });
    renderDetail({ work: withResume, playingTrackIndex: null });
    expect(screen.getByRole("progressbar", { name: "再開位置" })).toBeInTheDocument();

    cleanup();
    renderDetail({ work: makeWork({ resume: null }), playingTrackIndex: null });
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("進捗割合が極小でもaria-valuenowは丸めた実割合のまま（表示幅の最小保証とは独立）", () => {
    // offsetSec=1 / totalDurationSec相当=200 → 実割合は0.5%。表示上の最小幅保証
    // （resumeProgressBarWidth）はaria値に影響しないことをここで確認する。
    // 実際の最小幅ロジック自体はresumeProgress.test.tsで検証する。
    const work = makeWork({ resume: { playlistId, trackId: trackId1, offsetSec: 1 } });
    renderDetail({ work, playingTrackIndex: null });
    const bar = screen.getByRole("progressbar", { name: "再開位置" });
    expect(bar.getAttribute("aria-valuenow")).toBe("1");
  });
});

describe("WorkPage: ルートの再設定直後の描画", () => {
  it("設定のルートだけが先に替わっても、旧ルート配下の作品と編集 snapshot を例外なく描画する", () => {
    const work = makeWork();
    rootState.folder = "/another-root";
    rootState.snapshot = buildWorkEditSnapshotOf(work);

    expect(() => renderDetail({ work })).not.toThrow();
    expect(screen.getByRole("button", { name: "最初から再生" })).toBeInTheDocument();
  });
});

describe("WorkPage: 登録解除", () => {
  it("その他メニューから解除を選び確認ダイアログで解除するとmutation.mutateAsyncを呼ぶ", async () => {
    const mutateAsync = vi.fn(() => new Promise<void>(() => {}));
    renderDetail({ deleteMutation: makeDeleteMutationStub({ mutateAsync }) });

    await userEvent.click(screen.getByRole("button", { name: "その他" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "登録解除" }));
    expect(screen.getByRole("alertdialog", { name: "登録解除" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "解除する" }));
    expect(mutateAsync).toHaveBeenCalledWith("w1");
  });

  it("確認ダイアログをキャンセルするとmutation.mutateAsyncを呼ばない", async () => {
    const mutateAsync = vi.fn();
    renderDetail({ deleteMutation: makeDeleteMutationStub({ mutateAsync }) });

    await userEvent.click(screen.getByRole("button", { name: "その他" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "登録解除" }));
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));

    expect(mutateAsync).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("解除に成功すると、prepareUnregister が返した関数を1回呼ぶ。失敗したときは呼ばない", async () => {
    const after = vi.fn();
    const prepareUnregister = vi.fn(() => after);
    const mutateAsync = vi.fn(async () => {});
    const view = renderDetail({
      deleteMutation: makeDeleteMutationStub({ mutateAsync }),
      prepareUnregister,
    });

    await userEvent.click(screen.getByRole("button", { name: "その他" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "登録解除" }));
    fireEvent.click(screen.getByRole("button", { name: "解除する" }));
    await waitFor(() => expect(after).toHaveBeenCalledTimes(1));
    expect(prepareUnregister).toHaveBeenCalledWith("w1");
    view.unmount();

    const failingAfter = vi.fn();
    const failing = vi.fn(async () => {
      throw new Error("failed");
    });
    renderDetail({
      deleteMutation: makeDeleteMutationStub({ mutateAsync: failing }),
      prepareUnregister: () => failingAfter,
    });
    await userEvent.click(screen.getByRole("button", { name: "その他" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "登録解除" }));
    fireEvent.click(screen.getByRole("button", { name: "解除する" }));
    // 失敗がエラーのトーストとして届いた（catch を通った）あとで、呼ばれていないことを見る
    await waitFor(() =>
      expect(toastRequests()).toContainEqual(expect.objectContaining({ variant: "error" })),
    );
    expect(failingAfter).not.toHaveBeenCalled();
  });

  it("解除に成功するとuseToast経由でsuccessトーストの表示要求を出す", async () => {
    const mutateAsync = vi.fn(async () => {});
    renderDetail({
      work: makeWork({ title: "作品X" }),
      deleteMutation: makeDeleteMutationStub({ mutateAsync }),
    });

    await userEvent.click(screen.getByRole("button", { name: "その他" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "登録解除" }));
    fireEvent.click(screen.getByRole("button", { name: "解除する" }));

    await waitFor(() =>
      expect(toastRequests()).toContainEqual(
        expect.objectContaining({
          message: "「作品X」を登録解除しました",
          variant: "success",
        }),
      ),
    );
  });

  it("解除に成功すれば、WorkPageがアンマウント済みでもトーストが届く", async () => {
    let resolveDelete!: () => void;
    const mutateAsync = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveDelete = resolve;
        }),
    );
    const view = renderDetail({
      work: makeWork({ title: "作品Y" }),
      deleteMutation: makeDeleteMutationStub({ mutateAsync }),
    });

    await userEvent.click(screen.getByRole("button", { name: "その他" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "登録解除" }));
    fireEvent.click(screen.getByRole("button", { name: "解除する" }));
    view.unmount();
    resolveDelete();

    await waitFor(() =>
      expect(toastRequests()).toContainEqual(
        expect.objectContaining({ message: "「作品Y」を登録解除しました" }),
      ),
    );
  });
});

describe("WorkPage: 再生操作の配線", () => {
  it("「最初から再生」はplayWork(作品, 0)を呼ぶ", () => {
    renderDetail({ work: makeWork({ resume: null }) });
    fireEvent.click(screen.getByRole("button", { name: "最初から再生" }));
    expect(playWork).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }), 0);
  });

  it("トラック一覧で選んだトラックはplayWork(作品, trackIndex)に渡る", () => {
    renderDetail();
    fireEvent.click(screen.getByTestId("track-list"));
    expect(playWork).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }), 2);
  });

  it("「続きから再生」はresumeWork(work)を呼ぶ", () => {
    const work = makeWork({ resume: { playlistId, trackId: trackId1, offsetSec: 30 } });
    renderDetail({ work });
    fireEvent.click(screen.getByRole("button", { name: "続きから再生" }));
    expect(resumeWork).toHaveBeenCalledWith(work);
    expect(playWork).not.toHaveBeenCalled();
  });

  it("ロード済みのときの主ボタンはtogglePlayを呼び、新規再生は始めない", () => {
    renderDetail({ playingTrackIndex: 0, isPlaybackActive: true });
    fireEvent.click(screen.getByRole("button", { name: "一時停止" }));
    expect(togglePlay).toHaveBeenCalledTimes(1);
    expect(playWork).not.toHaveBeenCalled();
    expect(resumeWork).not.toHaveBeenCalled();
  });
});

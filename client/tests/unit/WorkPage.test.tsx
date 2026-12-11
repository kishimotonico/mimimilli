// WorkPage の進捗バー・登録解除・再生操作の配線を、実の子コンポーネントと実のプレイヤーで確認する。
// 主ボタンの状態ごとの表示は WorkPlayButton.test.tsx が持つ。
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Work } from "@mimimilli/shared";
import { QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider, createStore } from "jotai";
import { WorkPage } from "../../src/features/work-page/ui/WorkPage";
import { currentEntry } from "../../src/entities/player/model/queue";
import { mockApi } from "../helpers/api";
import {
  createTestPlaybackService,
  replaceRequest,
  TestPlaybackProvider,
  untilLoaded,
  type TestPlayback,
} from "../helpers/playbackService";
import { buildWork, buildWorkEditSnapshotOf, testUuid } from "../helpers/builders";
import { TooltipHostWrapper } from "../helpers/tooltip";
import { toastRequests } from "../helpers/toasts";
import { createTestQueryClient } from "../helpers/render";

let prepared: Work;
let playback: TestPlayback;

afterEach(() => {
  cleanup();
});

const variantId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const trackId1 = testUuid(1);
const trackId2 = testUuid(2);

function makeWork(overrides: Partial<Work> = {}): Work {
  return buildWork({
    id: "w1",
    physicalPath: "/lib/w1",
    totalDurationSec: 200,
    addedAt: "2025-01-01T00:00:00.000Z",
    defaultVariantId: variantId,
    variants: [
      {
        id: variantId,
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
  prepared = props.work ?? makeWork();
  playback = createTestPlaybackService();
  playback.serve([prepared]);
  mockApi({
    "GET /api/works/:id/source": () => buildWorkEditSnapshotOf(prepared),
    "GET /api/tags": [],
    "GET /api/tag-prefixes": [],
    "POST /api/playlists/containing": { playlistCount: 0 },
  });
  const queryClient = createTestQueryClient();
  return render(
    <WorkPage
      work={makeWork()}
      playingTrackId={null}
      isPlaybackActive={false}
      bookmarkMutation={makeBookmarkMutationStub()}
      deleteMutation={makeDeleteMutationStub()}
      prepareUnregister={() => () => {}}
      onTagClick={vi.fn()}
      {...props}
    />,
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={queryClient}>
          <JotaiProvider store={createStore()}>
            <TestPlaybackProvider service={playback.service}>
              <TooltipHostWrapper>{children}</TooltipHostWrapper>
            </TestPlaybackProvider>
          </JotaiProvider>
        </QueryClientProvider>
      ),
    },
  );
}

describe("WorkPage: 主ボタンへの再生状態の受け渡し", () => {
  it("ロード済みで再生中なら「一時停止」、一時停止中なら「再生を再開」になる", () => {
    const view = renderDetail({ playingTrackId: trackId1, isPlaybackActive: true });
    expect(screen.getByRole("button", { name: "一時停止" })).toBeInTheDocument();
    view.unmount();

    renderDetail({ playingTrackId: trackId1, isPlaybackActive: false });
    expect(screen.getByRole("button", { name: "再生を再開" })).toBeInTheDocument();
  });
});

describe("WorkPage: 進捗バー", () => {
  it("履歴があるときだけカバーに進捗バーを表示する（role=progressbar）", () => {
    const withResume = makeWork({ resume: { variantId, trackId: trackId1, offsetSec: 50 } });
    renderDetail({ work: withResume, playingTrackId: null });
    expect(screen.getByRole("progressbar", { name: "再開位置" })).toBeInTheDocument();

    cleanup();
    renderDetail({ work: makeWork({ resume: null }), playingTrackId: null });
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("進捗割合が極小でもaria-valuenowは丸めた実割合のまま（表示幅の最小保証とは独立）", () => {
    // offsetSec=1 / totalDurationSec相当=200 → 実割合は0.5%。表示上の最小幅保証
    // （resumeProgressBarWidth）はaria値に影響しないことをここで確認する。
    // 実際の最小幅ロジック自体はresumeProgress.test.tsで検証する。
    const work = makeWork({ resume: { variantId, trackId: trackId1, offsetSec: 1 } });
    renderDetail({ work, playingTrackId: null });
    const bar = screen.getByRole("progressbar", { name: "再開位置" });
    expect(bar.getAttribute("aria-valuenow")).toBe("1");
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
  const startedTrackId = () => {
    const entry = currentEntry(playback.service.getState().queue);
    return entry?.kind === "track" ? entry.trackId : null;
  };

  it("「最初から再生」は作品を準備して、作品まるごとを先頭のトラックから鳴らす", async () => {
    renderDetail({ work: makeWork({ resume: null }) });
    fireEvent.click(screen.getByRole("button", { name: "最初から再生" }));

    await waitFor(() => expect(startedTrackId()).toBe(trackId1));
    expect(playback.prepareWork).toHaveBeenCalledWith("w1");
    expect(playback.service.getState().queue.entries).toHaveLength(2);
  });

  it("トラック一覧で選んだトラックから作品まるごとを鳴らす", async () => {
    renderDetail();
    fireEvent.click(screen.getByRole("button", { name: "2を再生" }));

    await waitFor(() => expect(startedTrackId()).toBe(trackId2));
    expect(playback.service.getState().queue.entries).toHaveLength(2);
  });

  it("同じ作品をまるごと鳴らしているあいだのトラック行は、キューの中で移るだけ", async () => {
    renderDetail();
    fireEvent.click(screen.getByRole("button", { name: "最初から再生" }));
    await waitFor(() => expect(startedTrackId()).toBe(trackId1));
    const entryIds = playback.service.getState().queue.entries.map((entry) => entry.id);

    fireEvent.click(screen.getByRole("button", { name: "2を再生" }));

    expect(startedTrackId()).toBe(trackId2);
    expect(playback.service.getState().queue.entries.map((entry) => entry.id)).toEqual(entryIds);
    expect(playback.prepareWork).toHaveBeenCalledTimes(1);
  });

  it("「続きから再生」は再開位置から鳴らす", async () => {
    const work = makeWork({ resume: { variantId, trackId: trackId2, offsetSec: 30 } });
    renderDetail({ work });
    fireEvent.click(screen.getByRole("button", { name: "続きから再生" }));

    await waitFor(() => expect(startedTrackId()).toBe(trackId2));
    expect(playback.service.getState().positionSec).toBe(30);
  });

  it("ロード済みのときの主ボタンは再生の一時停止で、新規再生は始めない", async () => {
    renderDetail({ playingTrackId: trackId1, isPlaybackActive: true });
    await playback.service.enqueue(replaceRequest(prepared.id));
    await untilLoaded(playback.service);
    playback.engine().callbacks.onPlay();

    fireEvent.click(screen.getByRole("button", { name: "一時停止" }));

    expect(playback.engine().pause).toHaveBeenCalled();
    expect(playback.prepareWork).toHaveBeenCalledTimes(1);
  });
});

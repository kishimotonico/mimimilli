import { StrictMode, useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { buildWork } from "../helpers/builders";
import { createTestQueryClient } from "../helpers/render";
import { playingTrack } from "./fixtures/playerCore";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { Provider as JotaiProvider, createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useWorkResultsDismiss } from "../../src/widgets/work-list/ui/useWorkResultsDismiss";
import FocusMode from "../../src/features/player/ui/FocusMode";
import AppShell from "../../src/app/AppShell";
import { PLAYER_CORE_INITIAL, playerCoreAtom } from "../../src/entities/player/model/atoms";
import { appRouteAtom, appRouteStore } from "../../src/entities/navigation/model/appRouteStore";
import { FOCUS_IDLE_MS } from "../../src/features/player/model/useFocusIdle";
import { seedAppMode, seedRoute } from "../helpers/route";

const playerActions = {
  togglePlay: vi.fn(),
  next: vi.fn(),
  previous: vi.fn(),
  seek: vi.fn(),
  setVolume: vi.fn(),
  setPlaybackRate: vi.fn(),
  setAbPoint: vi.fn(),
  retry: vi.fn(),
  dismissError: vi.fn(),
};

vi.mock("../../src/entities/player/model/PlaybackServiceProvider", () => ({
  usePlaybackService: () => playerActions,
}));

function DismissProbe({ onDeselect }: { onDeselect: () => void }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  useWorkResultsDismiss(true, onDeselect, el, "button");
  return <div ref={setEl} />;
}

function seedStore({ playing, canBack = true }: { playing: boolean; canBack?: boolean }) {
  const store = createStore();
  seedAppMode(store, "library");
  store.set(appRouteStore.sync.historyAvailabilityAtom, { canBack, canForward: false });
  seedRoute(store, (route) => ({ ...route, layer: { kind: "focus" } }));
  if (playing) {
    store.set(playerCoreAtom, {
      ...PLAYER_CORE_INITIAL,
      currentTrack: playingTrack("work-1", 1, { workTitle: "Work 1" }),
    });
  }
  return store;
}

function seededQueryClient() {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(
    WORK_QUERY_KEYS.detail("work-1"),
    buildWork({ id: "work-1", title: "Work 1" }),
  );
  return queryClient;
}

function setup({
  playing,
  canBack = true,
  onDeselect,
}: {
  playing: boolean;
  canBack?: boolean;
  onDeselect?: () => void;
}) {
  const store = seedStore({ playing, canBack });
  render(
    <StrictMode>
      <QueryClientProvider client={seededQueryClient()}>
        <JotaiProvider store={store}>
          {onDeselect && <DismissProbe onDeselect={onDeselect} />}
          <FocusMode />
        </JotaiProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
  return store;
}

const exitButton = () => screen.getByRole("button", { name: "集中モードを出る" });

describe("集中モード", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("再生していないのに開いていたら、履歴を1件だけ戻る", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    setup({ playing: false });

    expect(screen.queryByRole("region", { name: "集中モード" })).toBeNull();
    expect(back).toHaveBeenCalledOnce();
  });

  it("再生していないのに開いていて戻り先が無ければ、置き換えで外す", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const store = setup({ playing: false, canBack: false });

    expect(back).not.toHaveBeenCalled();
    expect(store.get(appRouteAtom).layer).toBeNull();
  });

  it("再生中は全面に出し、Esc で閉じる", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    setup({ playing: true });
    expect(screen.getByRole("region", { name: "集中モード" })).toBeInTheDocument();

    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(back).toHaveBeenCalledOnce();
  });

  it("⤡ で閉じる", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    setup({ playing: true });

    fireEvent.click(exitButton());
    expect(back).toHaveBeenCalledOnce();
    expect(playerActions.togglePlay).not.toHaveBeenCalled();
  });

  it("モーダルが開いているあいだの Esc では閉じない", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    setup({ playing: true });
    const dialog = document.createElement("div");
    dialog.setAttribute("data-scope", "dialog");
    dialog.setAttribute("data-part", "content");
    document.body.appendChild(dialog);

    fireEvent.keyDown(document.body, { key: "Escape" });
    dialog.remove();
    expect(back).not.toHaveBeenCalled();
  });

  it("速度メニューを開いた Esc はメニューだけを閉じ、2回目の Esc で集中モードが閉じる", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    setup({ playing: true });

    await userEvent.click(screen.getByRole("button", { name: /^再生速度/ }));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(back).not.toHaveBeenCalled();

    await userEvent.keyboard("{Escape}");
    expect(back).toHaveBeenCalledOnce();
  });

  it("選択中の作品があるライブラリの上で Esc を押しても、集中モードだけが閉じて選択は残る", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const onDeselect = vi.fn();
    setup({ playing: true, onDeselect });

    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(back).toHaveBeenCalledOnce();
    expect(onDeselect).not.toHaveBeenCalled();
  });

  it("面のクリックで再生/一時停止し、シーク行のクリックは伝えない", () => {
    setup({ playing: true });

    fireEvent.click(screen.getByTestId("focus-seek-row"));
    expect(playerActions.togglePlay).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("region", { name: "集中モード" }));
    expect(playerActions.togglePlay).toHaveBeenCalledOnce();
  });

  it("無操作が既定時間続くと ⤡ とタイトルがフェードし、操作で戻る", () => {
    vi.useFakeTimers();
    setup({ playing: true });
    const exit = exitButton();
    act(() => {
      vi.advanceTimersByTime(FOCUS_IDLE_MS + 100);
    });
    expect(exit).toHaveClass("is-idle");

    act(() => {
      fireEvent.keyDown(window, { key: "ArrowRight" });
    });
    expect(exit).not.toHaveClass("is-idle");
  });

  it("再生エラーが出ているあいだ、通知と再試行・閉じるを出す", async () => {
    const store = setup({ playing: true });
    expect(screen.queryByRole("status")).toBeNull();

    act(() => {
      store.set(playerCoreAtom, {
        ...store.get(playerCoreAtom),
        playbackError: { kind: "engine", error: { source: "media", message: "読み込めません" } },
      });
    });
    expect(screen.getByRole("status")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "再試行" }));
    expect(playerActions.retry).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(playerActions.dismissError).toHaveBeenCalledOnce();
    expect(playerActions.togglePlay).not.toHaveBeenCalled();
  });

  it("開くと面へフォーカスし、閉じると開く前の要素へ戻す（StrictMode でも取り違えない）", () => {
    vi.useFakeTimers();
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const store = setup({ playing: true, canBack: false });
    act(() => {
      vi.runAllTimers();
    });
    expect(screen.getByRole("region", { name: "集中モード" })).toHaveFocus();

    act(() => {
      fireEvent.click(exitButton());
    });
    act(() => {
      vi.runAllTimers();
    });
    expect(store.get(appRouteAtom).layer).toBeNull();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it("開く前のフォーカスが body のときは、閉じるとバー・ポップアップの ⤢ へ戻す", () => {
    vi.useFakeTimers();
    const entry = document.createElement("button");
    entry.setAttribute("data-focus-open", "");
    document.body.append(entry);
    (document.activeElement as HTMLElement | null)?.blur();
    const store = setup({ playing: true, canBack: false });
    act(() => {
      vi.runAllTimers();
    });

    act(() => {
      fireEvent.click(exitButton());
    });
    act(() => {
      vi.runAllTimers();
    });
    expect(store.get(appRouteAtom).layer).toBeNull();
    expect(entry).toHaveFocus();
    entry.remove();
  });

  it("開いているあいだ、アプリシェルと再生バー・ポップアップを操作できなくする", () => {
    const store = seedStore({ playing: true });
    const { container } = render(
      <JotaiProvider store={store}>
        <AppShell
          topBar={<header>top</header>}
          addressBar={<nav>address</nav>}
          sidebar={<aside>side</aside>}
          body={<p>body</p>}
          layer={null}
          transportBar={<div data-testid="dock">dock</div>}
        />
      </JotaiProvider>,
    );

    expect(container.querySelector(".mle-frame")).toHaveAttribute("inert");
    expect(screen.getByTestId("dock").parentElement).toHaveAttribute("inert");

    act(() => {
      seedRoute(store, (route) => ({ ...route, layer: null }));
    });
    expect(container.querySelector(".mle-frame")).not.toHaveAttribute("inert");
    expect(screen.getByTestId("dock").parentElement).not.toHaveAttribute("inert");
  });
});

import { createElement, type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider, createStore } from "jotai";
import { afterEach, describe, expect, it } from "vitest";
import { playerQueueAtom } from "../../src/entities/player/model/atoms";
import { queuePanelAtom } from "../../src/features/player/model/queuePanel";
import { QueueDrawer } from "../../src/features/player/ui/queue/QueuePanel";
import { createTestQueryClient } from "../helpers/render";
import { TestPlaybackProvider } from "../helpers/playbackService";
import { wholeEntries } from "../helpers/playQueueFixtures";

afterEach(cleanup);

describe("キューの一覧", () => {
  it("詳細キャッシュが無くても、項目の控えから残りの数と時間を出す", () => {
    const store = createStore();
    store.set(playerQueueAtom, {
      entries: wholeEntries(1, 3),
      cursorId: "w1t0",
      unplayable: new Map(),
      preparedDurations: new Map(),
      canRestorePrevious: false,
    });
    store.set(queuePanelAtom, { open: true, focusCurrent: false, session: 1 });
    const client = createTestQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          JotaiProvider,
          { store },
          createElement(TestPlaybackProvider, null, children),
        ),
      );

    render(createElement(QueueDrawer), { wrapper });

    expect(screen.getByText("残り 2 トラック · 0:20")).toBeTruthy();
  });
});

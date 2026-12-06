// DLsite 取得の進捗イベントでは、状態の変わっていない未登録候補の行を描き直さない。
import { act, createElement, Fragment } from "react";
import { cleanup, render } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import UnregisteredTab from "../../src/features/scan/ui/scanModal/unregistered/UnregisteredTab";
import * as scanCandidatesCache from "../../src/entities/scan/scanCandidatesCache";
import { dlsiteJobStoreAtom } from "../../src/entities/dlsite/model/dlsiteJobStore";
import { mockApi } from "../helpers/api";
import { buildScanCandidate } from "../helpers/builders";
import { createFakeDlsiteJobStore } from "../helpers/fakeJobStores";
import { TooltipHostWrapper } from "../helpers/tooltip";
import { clearResizeObservers } from "./setup";
import {
  flushUnregisteredListSize,
  mockUnregisteredListSize,
} from "../helpers/unregisteredListSize";
import { createTestQueryClient } from "../helpers/render";

const rowRenders = vi.hoisted(() => ({ count: 0 }));

vi.mock(import("../../src/features/scan/ui/scanModal/unregistered/RjCodeCell"), async (load) => {
  const actual = await load();
  const Counting = (props: Parameters<typeof actual.default>[0]) => {
    rowRenders.count += 1;
    return actual.default(props);
  };
  return { ...actual, default: Counting };
});

let restoreSize: () => void;
beforeEach(() => {
  restoreSize = mockUnregisteredListSize();
  mockApi({
    "GET /api/scan/candidates": { scanCompleted: true, candidates: [] },
    "GET /api/scan/candidates/exclusions": { exclusions: [] },
  });
});

afterEach(() => {
  cleanup();
  clearResizeObservers();
  restoreSize();
});

describe("UnregisteredTab の描画回数", () => {
  it("DLsite 取得の進捗で、状態の変わっていない行は描き直されない", async () => {
    const candidates = [
      buildScanCandidate({ path: "dlsite/作品A", inferredTitle: "作品A", rjCode: "RJ100001" }),
      buildScanCandidate({ path: "dlsite/作品B", inferredTitle: "作品B", rjCode: "RJ100002" }),
      buildScanCandidate({ path: "dlsite/作品C", inferredTitle: "作品C" }),
    ];
    const queryClient = createTestQueryClient();
    const store = createStore();
    const job = createFakeDlsiteJobStore({});
    store.set(dlsiteJobStoreAtom, job);
    queryClient.setQueryData(scanCandidatesCache.SCAN_CANDIDATES_QUERY_KEY, {
      scanCompleted: true,
      candidates,
    });
    render(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(
          JotaiProvider,
          { store },
          createElement(
            Fragment,
            null,
            createElement(UnregisteredTab, { onRegistered: () => {}, onOpenFiles: () => {} }),
          ),
        ),
      ),
      { wrapper: TooltipHostWrapper },
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      flushUnregisteredListSize();
    });
    expect(rowRenders.count).toBeGreaterThanOrEqual(candidates.length);

    rowRenders.count = 0;
    for (let processed = 0; processed < 3; processed += 1) {
      act(() =>
        job.setState((state) => ({
          ...state,
          revision: state.revision + 1,
          job: {
            jobId: "job-1",
            status: "running",
            codes: new Map(),
            progress: { processed, total: 3 },
          },
        })),
      );
    }

    expect(rowRenders.count).toBe(0);
  });
});

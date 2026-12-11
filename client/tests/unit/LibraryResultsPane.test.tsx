import { createElement } from "react";
import { act, render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { folderShape, isErrorOnly } from "../../src/entities/library/folderShape";
import LibraryResultsPane from "../../src/features/library/ui/LibraryResultsPane";
import { mockApi } from "../helpers/api";
import { buildScanDiagnostics, buildWorkListItem } from "../helpers/builders";
import { buildNavActions, buildReadyState, buildWorksView } from "./fixtures/libraryNav";
import { LibraryNavigationStub } from "./fixtures/LibraryNavigationStub";
import { createTestQueryClient } from "../helpers/render";

vi.mock(import("../../src/widgets/work-list/ui/WorkBulkActionsProvider"), () => ({
  useWorkBulkActions: () => ({ setBookmark: vi.fn(), addTag: vi.fn(), unregister: vi.fn() }),
}));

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

const BANNER = "1件の作品がデータ不整合のため除外されました";

function renderPane(folderId: string) {
  const api = mockApi({
    "GET /api/scan/diagnostics": buildScanDiagnostics({
      dataIntegrityWorks: [{ workId: "a", title: null }],
    }),
    "GET /api/works/missing-count": { total: 0 },
  });
  const view = buildWorksView({ folderId });
  render(
    createElement(
      QueryClientProvider,
      { client: createTestQueryClient() },
      createElement(
        LibraryNavigationStub,
        { state: buildReadyState({ folderId }), actions: buildNavActions() },
        createElement(LibraryResultsPane, {
          view,
          result: {
            works: [buildWorkListItem({ id: "w1", title: "作品" })],
            hasNextPage: false,
            worksTotal: 1,
            worksStats: { trackCount: 0, durationSec: 0 },
            isFetchingNextPage: false,
            fetchNextPage: vi.fn(),
            refetchWorks: vi.fn(),
          },
          worksQueryKey: "k",
          isPending: false,
          showGrid: false,
          dockedBarActive: false,
          isErrorRow: isErrorOnly(folderShape(view.folder.query)),
          missingWorksCount: 0,
          onTagClick: vi.fn(),
          workIds: { data: undefined, fetchAll: vi.fn() },
        }),
      ),
    ),
  );
  return api;
}

describe("LibraryResultsPane のデータ不整合バナー", () => {
  it("条件が hasError だけのスマートフォルダーでは出す", async () => {
    renderPane("error");
    expect(await screen.findByText(BANNER)).toBeInTheDocument();
  });

  it("それ以外のスマートフォルダーでは出さない", async () => {
    const api = renderPane("all");
    // 診断が取得できる状況でも出ないこと（取得自体は他の画面でも行われうる）
    await vi.waitFor(() => expect(api.requestsTo("GET /api/scan/diagnostics").length).toBe(0));
    await act(async () => {});
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
  });
});

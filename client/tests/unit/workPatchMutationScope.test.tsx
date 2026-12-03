import { createElement, type ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Work } from "@mimimilli/shared";
import { buildNav } from "./fixtures/libraryNav";
import type { ReadyLibraryViewState } from "../../src/features/library/model/useLibraryNavigation";
import { WorkDetailPatchScope } from "../../src/features/library/ui/preview/WorkDetailPatchScope";
import { SETTINGS_QUERY_KEYS } from "../../src/entities/settings/queryKeys";
import { apiResponse, mockApi } from "../helpers/api";
import {
  buildResolvedPlaylist,
  buildSettings,
  buildWork,
  buildWorkEditSnapshotOf,
  buildWorkSourceMutationResult,
} from "../helpers/builders";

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

const baseNav: ReadyLibraryViewState = buildNav({ library: { selectedWorkId: "work-a" } });

function makeWork(id: string): Work {
  const playlist = buildResolvedPlaylist(1, ["track"]);
  return buildWork({
    id,
    title: `作品 ${id}`,
    physicalPath: `/lib/${id}`,
    totalDurationSec: 60,
    defaultPlaylistId: playlist.id,
    playlists: [playlist],
  });
}

function renderScopedDetail(workId: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(SETTINGS_QUERY_KEYS.all(), buildSettings({ rootFolder: "/lib" }));
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);

  return render(
    <WorkDetailPatchScope
      key={workId}
      work={makeWork(workId)}
      nav={{ ...baseNav, selectedWorkId: workId }}
      searchQuery=""
      playingTrackIndex={null}
      onTagClick={vi.fn()}
      onOpenWorkPage={vi.fn()}
    />,
    { wrapper },
  );
}

describe("WorkDetailPatchScope", () => {
  let titlePatchReply: (body: { title?: string }) => Promise<Response> | Response;

  beforeEach(() => {
    titlePatchReply = () =>
      apiResponse(
        buildWorkSourceMutationResult(buildWorkEditSnapshotOf(makeWork("work-a"), "revision-2")),
      );
    mockApi({
      "PATCH /api/works/:id/bookmark": ({ params }) =>
        params.id === "work-a"
          ? new Response(JSON.stringify({ error: "server error" }), { status: 500 })
          : { bookmarked: true },
      "GET /api/works/:id/source": ({ params }) =>
        buildWorkEditSnapshotOf(makeWork(params.id!), "revision-1"),
      "PATCH /api/works/:id": ({ body }) => titlePatchReply(body as { title?: string }),
      "GET /api/works/:id": ({ params }) => makeWork(params.id!),
      "GET /api/settings": buildSettings({ rootFolder: "/lib" }),
      "GET /api/tag-prefixes": [],
    });
  });

  it("作品 A で失敗した mutation 状態が作品 B に持ち越されない", async () => {
    const { rerender } = renderScopedDetail("work-a");

    fireEvent.click(screen.getByRole("button", { name: "ブックマークに追加" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("ブックマークを更新できませんでした。");
    });

    rerender(
      <WorkDetailPatchScope
        key="work-b"
        work={makeWork("work-b")}
        nav={{ ...baseNav, selectedWorkId: "work-b" }}
        searchQuery=""
        playingTrackIndex={null}
        onTagClick={vi.fn()}
        onOpenWorkPage={vi.fn()}
      />,
    );

    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      screen.getByRole("button", { name: "ブックマークに追加", hidden: true }),
    ).not.toBeDisabled();
  });
});

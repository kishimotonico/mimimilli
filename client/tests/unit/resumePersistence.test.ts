import { createElement, type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { beforeEach, describe, expect, it } from "vitest";
import { useResumePersistenceController } from "../../src/features/player/model/useResumePersistence";
import { PlayerController } from "../../src/entities/player/model/playerController";
import { resolveResume } from "../../src/entities/player/model/resolveResume";
import type { ResolvedTrack, Track, Work } from "../../src/entities/work/model";
import { apiError, apiNoContent, mockApi, type ApiMock } from "../helpers/api";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { buildWork, buildWorkListItem, testUuid } from "../helpers/builders";

const RESUME_ROUTE = "POST /api/works/:id/resume";
let api: ApiMock;

const playlistId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const track: Track = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  title: "Track",
  file: "track.wav",
};

const resolvedTrack: ResolvedTrack = { ...track, durationSec: 60, durationKind: "resolved" };

function loadedController() {
  const controller = new PlayerController();
  controller.dispatch({
    type: "startRequested",
    item: {
      source: { kind: "work", work: buildWorkListItem({ id: "work-1" }) },
      playlistId,
      tracks: [track],
      trackIndex: 0,
      completionScope: "work",
    },
  });
  return controller;
}

function queryWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return { queryClient, wrapper };
}

function options() {
  return { engineRef: { current: null }, controller: loadedController() };
}

beforeEach(() => {
  api = mockApi({ [RESUME_ROUTE]: () => apiNoContent() });
});

describe("resume persistence port", () => {
  it("レジュームをController向けのtrack indexと相対位置へ解決する", () => {
    const work = buildWork({
      id: "work-1",
      defaultPlaylistId: playlistId,
      playlists: [{ id: playlistId, name: "default", tracks: [resolvedTrack] }],
      resume: { playlistId, trackId: track.id, offsetSec: 15 },
    });

    expect(resolveResume(work)).toEqual({
      playlistId,
      tracks: [resolvedTrack],
      trackIndex: 0,
      positionSec: 15,
    });
  });

  it("resumeのtrackを解決できない場合はdefault playlistの先頭を返す", () => {
    const work = buildWork({
      id: "work-1",
      defaultPlaylistId: playlistId,
      playlists: [{ id: playlistId, name: "default", tracks: [resolvedTrack] }],
      resume: { playlistId, trackId: testUuid(9), offsetSec: 15 },
    });

    expect(resolveResume(work)).toEqual({
      playlistId,
      tracks: [resolvedTrack],
      trackIndex: 0,
      positionSec: 0,
    });
  });

  it("飛行中の保存後に次の保存を直列化し、先行保存の失敗後も継続する", async () => {
    let rejectFirstSave: ((reason?: unknown) => void) | undefined;
    let saveCount = 0;
    api = mockApi({
      [RESUME_ROUTE]: () => {
        saveCount += 1;
        if (saveCount > 1) return apiNoContent();
        return new Promise<Response>((_resolve, reject) => {
          rejectFirstSave = reject;
        });
      },
    });
    const { wrapper } = queryWrapper();
    const { result } = renderHook(() => useResumePersistenceController(options()), { wrapper });

    act(() => {
      result.current.saveCurrentResume("flush", 75);
      result.current.enqueueResumeSave(
        "work-1",
        {
          playlistId,
          trackId: track.id,
          offsetSec: 0,
        },
        "completed",
      );
    });
    expect(api.requestsTo(RESUME_ROUTE)).toHaveLength(1);

    act(() => rejectFirstSave?.(new Error("保存失敗")));
    await waitFor(() => expect(api.requestsTo(RESUME_ROUTE)).toHaveLength(2));
    const lastSave = api.requestsTo(RESUME_ROUTE)[1];
    expect(lastSave?.params.id).toBe("work-1");
    expect(lastSave?.body).toEqual({ playlistId, trackId: track.id, offsetSec: 0 });
  });

  it("保存が成功したら、作品の詳細の resume を保存した値へ差し替える", async () => {
    const { queryClient, wrapper } = queryWrapper();
    queryClient.setQueryData(
      WORK_QUERY_KEYS.detail("work-1"),
      buildWork({ id: "work-1", resume: null }),
    );
    const { result } = renderHook(() => useResumePersistenceController(options()), { wrapper });

    await act(() =>
      result.current.enqueueResumeSave(
        "work-1",
        { playlistId, trackId: track.id, offsetSec: 12 },
        "pause",
      ),
    );

    expect(queryClient.getQueryData<Work>(WORK_QUERY_KEYS.detail("work-1"))?.resume).toEqual({
      playlistId,
      trackId: track.id,
      offsetSec: 12,
    });
  });

  it("5秒ごとの interval 保存は成功しても詳細を差し替えず stale にするだけで、描き直さない。pause の保存は差し替える", async () => {
    const { queryClient, wrapper } = queryWrapper();
    const detail = buildWork({ id: "work-1", resume: null });
    queryClient.setQueryData(WORK_QUERY_KEYS.detail("work-1"), detail);
    let renders = 0;
    renderHook(
      () => {
        renders += 1;
        return useQuery({
          queryKey: WORK_QUERY_KEYS.detail("work-1"),
          queryFn: () => detail,
          staleTime: Infinity,
        }).data?.title;
      },
      { wrapper },
    );
    const { result } = renderHook(() => useResumePersistenceController(options()), { wrapper });
    const resume = { playlistId, trackId: track.id, offsetSec: 12 };
    const rendersBefore = renders;

    await act(() => result.current.enqueueResumeSave("work-1", resume, "interval"));
    expect(queryClient.getQueryData<Work>(WORK_QUERY_KEYS.detail("work-1"))).toBe(detail);
    expect(queryClient.getQueryState(WORK_QUERY_KEYS.detail("work-1"))?.isInvalidated).toBe(true);
    expect(renders).toBe(rendersBefore);
    expect(api.requestsTo(RESUME_ROUTE)).toHaveLength(1);

    await act(() => result.current.enqueueResumeSave("work-1", resume, "pause"));
    expect(queryClient.getQueryData<Work>(WORK_QUERY_KEYS.detail("work-1"))?.resume).toEqual(
      resume,
    );
  });

  it("保存が失敗したら、作品の詳細は変えない", async () => {
    api = mockApi({ [RESUME_ROUTE]: () => apiError(500, "internal", "失敗") });
    const { queryClient, wrapper } = queryWrapper();
    queryClient.setQueryData(
      WORK_QUERY_KEYS.detail("work-1"),
      buildWork({ id: "work-1", resume: null }),
    );
    const { result } = renderHook(() => useResumePersistenceController(options()), { wrapper });

    await act(() =>
      result.current.enqueueResumeSave(
        "work-1",
        { playlistId, trackId: track.id, offsetSec: 12 },
        "pause",
      ),
    );

    expect(queryClient.getQueryData<Work>(WORK_QUERY_KEYS.detail("work-1"))?.resume).toBeNull();
  });
});

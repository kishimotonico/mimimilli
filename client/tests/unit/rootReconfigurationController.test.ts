import { QueryClientProvider, QueryObserver, useQuery } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  markReconfigurationAffectedQueriesStale,
  removeReconfigurationAffectedQueries,
  resetReconfigurationAffectedQueries,
} from "../../src/app/model/rootReconfigurationController";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { LIBRARY_QUERY_KEYS } from "../../src/entities/library/queryKeys";
import { SMART_FOLDER_QUERY_KEYS } from "../../src/entities/smart-folder/queryKeys";
import { PLAYLIST_QUERY_KEYS } from "../../src/entities/playlist/queryKeys";
import { TAG_QUERY_KEYS } from "../../src/entities/tag/queryKeys";
import { SCAN_QUERY_KEYS } from "../../src/entities/scan/queryKeys";
import { FILE_SYSTEM_QUERY_KEYS } from "../../src/entities/file-system/queryKeys";
import { createTestQueryClient } from "../helpers/render";

const AFFECTED_KEYS = [
  WORK_QUERY_KEYS.list({}),
  WORK_QUERY_KEYS.detail("work-1"),
  LIBRARY_QUERY_KEYS.allGroups(),
  SMART_FOLDER_QUERY_KEYS.all(),
  PLAYLIST_QUERY_KEYS.list(),
  PLAYLIST_QUERY_KEYS.detail("playlist-1"),
  LIBRARY_QUERY_KEYS.works({ name: "folder-1" }),
  TAG_QUERY_KEYS.all(),
  TAG_QUERY_KEYS.prefixes(),
  SCAN_QUERY_KEYS.last(),
  SCAN_QUERY_KEYS.candidates(),
  SCAN_QUERY_KEYS.candidateExclusions(),
  SCAN_QUERY_KEYS.diagnostics(),
  FILE_SYSTEM_QUERY_KEYS.directory("dlsite"),
];

describe("removeReconfigurationAffectedQueries", () => {
  it("旧rootに紐づく作品系・候補・fsキャッシュを破棄する", () => {
    const queryClient = createTestQueryClient();
    for (const queryKey of AFFECTED_KEYS) {
      queryClient.setQueryData(queryKey, { seeded: true });
    }

    removeReconfigurationAffectedQueries(queryClient);

    for (const queryKey of AFFECTED_KEYS) {
      expect(queryClient.getQueryData(queryKey)).toBeUndefined();
    }
  });

  it("settingsクエリなど再設定に無関係なキャッシュは残す", () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(["settings"], { rootFolder: "/audio/library" });

    removeReconfigurationAffectedQueries(queryClient);

    expect(queryClient.getQueryData(["settings"])).toEqual({ rootFolder: "/audio/library" });
  });

  it("マウント中のuseQuery（＝通常UIのobserver）がいると即座に再フェッチする（＝アンマウント後にしか呼べない理由）", async () => {
    const queryClient = createTestQueryClient();
    const queryFn = vi.fn().mockResolvedValue({ seeded: true });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    renderHook(() => useQuery({ queryKey: WORK_QUERY_KEYS.all(), queryFn }), { wrapper });
    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(1));

    removeReconfigurationAffectedQueries(queryClient);

    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));
  });
});

describe("resetReconfigurationAffectedQueries", () => {
  it("実行中のfetchを取り消さず、マウント中のuseQueryはpendingで止まらず新しいデータを取得する", async () => {
    const queryClient = createTestQueryClient();
    let resolveFirst!: (value: { seeded: boolean; refreshed: boolean }) => void;
    const queryFn = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<{ seeded: boolean; refreshed: boolean }>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValue({ seeded: true, refreshed: true });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    const { result } = renderHook(() => useQuery({ queryKey: WORK_QUERY_KEYS.all(), queryFn }), {
      wrapper,
    });
    await vi.waitFor(() =>
      expect(queryClient.getQueryState(WORK_QUERY_KEYS.all())?.fetchStatus).toBe("fetching"),
    );

    // ready到達時点で既に走っているfetchがある状況を模す。
    resetReconfigurationAffectedQueries(queryClient);
    resolveFirst({ seeded: true, refreshed: false });

    await vi.waitFor(() => expect(result.current.status).toBe("success"));
    expect(result.current.data).toEqual({ seeded: true, refreshed: true });
    expect(result.current.isPending).toBe(false);
  });

  it("スマートフォルダー一覧はデータを残したまま取り直す（サイドバーの前提を空にしない）", () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(SMART_FOLDER_QUERY_KEYS.all(), [{ id: "all" }]);
    queryClient.setQueryData(WORK_QUERY_KEYS.all(), { stale: true });

    resetReconfigurationAffectedQueries(queryClient);

    expect(queryClient.getQueryData(SMART_FOLDER_QUERY_KEYS.all())).toEqual([{ id: "all" }]);
    expect(queryClient.getQueryState(SMART_FOLDER_QUERY_KEYS.all())?.isInvalidated).toBe(true);
    expect(queryClient.getQueryData(WORK_QUERY_KEYS.all())).toBeUndefined();
  });

  it("settingsクエリなど再設定に無関係なキャッシュは対象にしない", () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(["settings"], { rootFolder: "/audio/library" });

    resetReconfigurationAffectedQueries(queryClient);

    expect(queryClient.getQueryData(["settings"])).toEqual({ rootFolder: "/audio/library" });
  });
});

describe("markReconfigurationAffectedQueriesStale", () => {
  it("生きたobserverがいても即座には再フェッチしない（refetchType:none）", async () => {
    const queryClient = createTestQueryClient();
    const queryFn = vi.fn().mockResolvedValue({ seeded: true });
    const observer = new QueryObserver(queryClient, {
      queryKey: WORK_QUERY_KEYS.all(),
      queryFn,
    });
    const unsubscribe = observer.subscribe(() => {});
    await vi.waitFor(() =>
      expect(queryClient.getQueryState(WORK_QUERY_KEYS.all())?.fetchStatus).toBe("idle"),
    );
    expect(queryFn).toHaveBeenCalledTimes(1);

    markReconfigurationAffectedQueriesStale(queryClient);
    // マイクロタスクが流れても再フェッチが起きないことを確認する
    await Promise.resolve();
    await Promise.resolve();
    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryState(WORK_QUERY_KEYS.all())?.isInvalidated).toBe(true);

    unsubscribe();
  });
});

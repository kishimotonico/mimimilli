// FilePreview: 再生キューの材料（playbackSourceEntries）を縛る回帰テスト。
// ファイル単体選択時に同じフォルダー内の他の音声を次トラックとして繋げること、
// フォルダー選択時は先頭の音声から再生することを確認する（旧 FilesView.handlePlayFile の挙動）。
import { createElement, type ReactNode } from "react";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { scanRecordQueryOptions } from "../../src/entities/scan/queryOptions";
import { Provider as JotaiProvider, createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import FilePreview from "../../src/features/files/ui/FilePreview";
import type { QueueRequest } from "../../src/entities/player/model/queueRequest";
import {
  filesSelectedPathAtom,
  toSelectedRelPath,
} from "../../src/entities/file-system/model/navigationAtoms";
import { seedFilesRoute } from "../helpers/route";
import { workspacePath, type FsEntry, type IdentityConflictDiagnostic } from "@mimimilli/shared";
import { SETTINGS_QUERY_KEYS } from "../../src/entities/settings/queryKeys";
import { mockApi, type ApiMock, type ApiRoutes } from "../helpers/api";
import {
  buildFsEntry,
  buildFsListing,
  buildScanDiagnostics,
  buildScanRecord,
  buildSettings,
  buildWorkSourceMutationResult,
} from "../helpers/builders";
import { createTestQueryClient } from "../helpers/render";

const enqueue = vi.fn();

vi.mock("../../src/entities/player/model/PlaybackServiceProvider", () => ({
  usePlaybackService: () => ({ enqueue, togglePlay: vi.fn() }),
}));

/** enqueue へ渡したファイルの列と、始めるファイルの位置 */
function playedFiles() {
  const request = enqueue.mock.calls[0]?.[0] as QueueRequest | undefined;
  return {
    files: request?.items.filter((item) => item.kind === "file") ?? [],
    index: request?.place.kind === "replace" ? request.place.start.itemIndex : null,
  };
}

function audioFile(name: string): FsEntry {
  return buildFsEntry({ path: name });
}

let api: ApiMock;

function renderPreview(
  selectedPath: string | null,
  entries: FsEntry[],
  diagnostics: IdentityConflictDiagnostic[] = [],
  routeOverrides: ApiRoutes = {},
  extra: ReactNode = null,
) {
  enqueue.mockClear();
  const settings = buildSettings({ rootFolder: "/lib" });
  api = mockApi({
    "GET /api/fs": buildFsListing(entries),
    "GET /api/scan/diagnostics": buildScanDiagnostics({ identityConflicts: diagnostics }),
    "GET /api/scan/candidates": { scanCompleted: true, candidates: [] },
    "GET /api/settings": settings,
    "POST /api/works/identity-conflicts/reassign": buildWorkSourceMutationResult(),
    ...routeOverrides,
  });
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(SETTINGS_QUERY_KEYS.all(), settings);
  const store = createStore();
  seedFilesRoute(store, { selectedRelPath: toSelectedRelPath(selectedPath) });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(JotaiProvider, { store }, children, extra),
    );
  render(createElement(FilePreview), { wrapper });
  return { store };
}

afterEach(cleanup);

describe("FilePreview 再生キュー", () => {
  it("音声2件のフォルダーで2件目のファイルを選び「このファイルを再生」→ 2件・2件目から再生される", async () => {
    const entries = [audioFile("audio1.wav"), audioFile("audio2.wav")];
    renderPreview("audio2.wav", entries);

    await userEvent.click(await screen.findByRole("button", { name: "このファイルを再生" }));

    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(playedFiles().files).toHaveLength(2);
    expect(playedFiles().index).toBe(1);
  });

  it("フォルダー選択時の「先頭の音声を再生」→ 1件目から再生される", async () => {
    const entries = [audioFile("audio1.wav"), audioFile("audio2.wav")];
    renderPreview(null, entries);

    await userEvent.click(await screen.findByRole("button", { name: "先頭の音声を再生" }));

    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(playedFiles().files).toHaveLength(2);
    expect(playedFiles().index).toBe(0);
  });
});

describe("FilePreview ID重複（単一ファイル形式）", () => {
  const metaPath = "b/single.mimimilli.json";
  const metaEntry = buildFsEntry({
    path: metaPath,
    fileType: "json",
    mediaKind: "other",
    preview: { kind: "unavailable", reason: "unsupported" },
  });

  it("重複対象のメタファイルを選ぶと、ID重複の説明と再採番ボタンが出る", async () => {
    renderPreview(
      metaPath,
      [metaEntry],
      [
        {
          kind: "identity_conflict",
          registeredTitle: null,
          registeredPath: null,
          workId: "w1",
          paths: [workspacePath("a/single.mimimilli.json"), workspacePath(metaPath)],
        },
      ],
    );

    expect(
      await screen.findByText("同じWork IDを持つメタファイルがあります。"),
    ).toBeInTheDocument();
    expect(screen.getByText("a/single.mimimilli.json")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "別の作品として取り込む" })).toBeInTheDocument();
  });

  it("メタファイル行の再採番に成功すると選択が外れ、親フォルダーのプレビューへ戻る", async () => {
    const { store } = renderPreview(
      metaPath,
      [metaEntry],
      [
        {
          kind: "identity_conflict",
          registeredTitle: null,
          registeredPath: null,
          workId: "w1",
          paths: [workspacePath("a/single.mimimilli.json"), workspacePath(metaPath)],
        },
      ],
    );

    await userEvent.click(await screen.findByRole("button", { name: "別の作品として取り込む" }));
    await userEvent.click(await screen.findByRole("button", { name: "取り込む" }));

    await waitFor(() => expect(store.get(filesSelectedPathAtom)).toBeNull());
    expect(api.requestsTo("POST /api/works/identity-conflicts/reassign")[0]?.body).toEqual({
      path: metaPath,
    });
  });

  it("再採番後の再取得でプレビューがアンマウントされても、選択は外れる", async () => {
    const conflict: IdentityConflictDiagnostic = {
      kind: "identity_conflict",
      registeredTitle: null,
      registeredPath: null,
      workId: "w1",
      paths: [workspacePath("a/single.mimimilli.json"), workspacePath(metaPath)],
    };
    let reassigned = false;
    const scanRecordGate = Promise.withResolvers<void>();
    // 再取得に時間のかかる購読者を置き、フック側の onSuccess の待ちを延ばす
    // （プレビューは先にアンマウントされる）
    function SlowScanRecordObserver() {
      useQuery(scanRecordQueryOptions);
      return null;
    }
    const { store } = renderPreview(
      metaPath,
      [metaEntry],
      [conflict],
      {
        "GET /api/scan/last": async () => {
          if (reassigned) await scanRecordGate.promise;
          return buildScanRecord();
        },
        "POST /api/works/identity-conflicts/reassign": () => {
          reassigned = true;
          return buildWorkSourceMutationResult();
        },
        "GET /api/fs": () => buildFsListing(reassigned ? [] : [metaEntry]),
        "GET /api/scan/diagnostics": () =>
          buildScanDiagnostics({ identityConflicts: reassigned ? [] : [conflict] }),
      },
      createElement(SlowScanRecordObserver),
    );

    await userEvent.click(await screen.findByRole("button", { name: "別の作品として取り込む" }));
    await userEvent.click(await screen.findByRole("button", { name: "取り込む" }));

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "別の作品として取り込む" })).toBeNull(),
    );
    scanRecordGate.resolve();
    await waitFor(() => expect(store.get(filesSelectedPathAtom)).toBeNull());
  });

  it("重複対象でないファイルにはID重複セクションを出さない", async () => {
    renderPreview(metaPath, [metaEntry]);

    await screen.findByText("single.mimimilli.json");
    expect(screen.queryByText("ID重複")).not.toBeInTheDocument();
  });
});

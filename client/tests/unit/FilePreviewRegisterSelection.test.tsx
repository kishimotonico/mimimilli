// Files の登録フローの状態が、選んでいるエントリーに結びついていることの確認。
import { createElement, type ReactNode } from "react";
import { render, screen, cleanup, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider, createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { workCreateResponseSchema, workRegisterPreviewSchema } from "@mimimilli/shared";
import FilePreview from "../../src/features/files/ui/FilePreview";
import { toSelectedRelPath } from "../../src/entities/file-system/model/navigationAtoms";
import { SETTINGS_QUERY_KEYS } from "../../src/entities/settings/queryKeys";
import { seedFilesRoute } from "../helpers/route";
import { mockApi } from "../helpers/api";
import {
  buildFsEntry,
  buildFsListing,
  buildScanDiagnostics,
  buildSettings,
  buildWorkEditSnapshot,
} from "../helpers/builders";
import { createTestQueryClient } from "../helpers/render";

vi.mock("../../src/entities/player/model/PlaybackServiceProvider", () => ({
  usePlaybackService: () => ({ playFiles: vi.fn(), togglePlay: vi.fn() }),
}));

function previewFor(title: string) {
  return workRegisterPreviewSchema.parse({
    suggestedTitle: title,
    tags: [],
    detectedRjCode: null,
    descendantWorkCount: 0,
    alreadyRegistered: false,
    orphanedMeta: false,
  });
}

function renderPreview(
  registerPreview: (path: string) => Promise<unknown> | unknown,
  projection: object = { status: "published" },
  createGate: Promise<void> = Promise.resolve(),
) {
  const settings = buildSettings({ rootFolder: "/lib" });
  const api = mockApi({
    "GET /api/fs": buildFsListing([
      buildFsEntry({ path: "a.mp3" }),
      buildFsEntry({ path: "b.mp3" }),
    ]),
    "GET /api/scan/diagnostics": buildScanDiagnostics(),
    "GET /api/scan/candidates": { scanCompleted: true, candidates: [] },
    "GET /api/settings": settings,
    "GET /api/tags": [],
    "GET /api/tag-prefixes": [],
    "GET /api/works/register-preview": (request) =>
      registerPreview(request.url.searchParams.get("path") ?? ""),
    "POST /api/works": async () => {
      await createGate;
      return workCreateResponseSchema.parse({
        snapshot: buildWorkEditSnapshot(),
        projection,
        coverSkipped: null,
      });
    },
  });
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(SETTINGS_QUERY_KEYS.all(), settings);
  const store = createStore();
  seedFilesRoute(store, { selectedRelPath: toSelectedRelPath("a.mp3") });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(JotaiProvider, { store }, children),
    );
  render(createElement(FilePreview), { wrapper });
  const select = (path: string) =>
    act(() => seedFilesRoute(store, { selectedRelPath: toSelectedRelPath(path) }));
  return { api, select };
}

afterEach(cleanup);

const registerButton = () => screen.findByRole("button", { name: "このファイルを作品として登録" });

describe("Filesの登録フローと選択", () => {
  it("preview の取得中に選択を替えると、別のエントリーの登録ダイアログは開かない", async () => {
    let resolvePreview: (value: unknown) => void = () => {};
    const { select } = renderPreview(() => new Promise((resolve) => (resolvePreview = resolve)));
    await userEvent.click(await registerButton());
    select("b.mp3");
    await screen.findAllByText("b.mp3");
    await act(async () => resolvePreview(previewFor("Aの作品")));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByDisplayValue("Aの作品")).toBeNull();
    expect(await registerButton()).toBeEnabled();
  });

  it("反映待ちの通知は、登録した対象にだけ出る", async () => {
    const { select } = renderPreview(() => previewFor("作品"), {
      status: "pending",
      reason: "error",
    });
    await userEvent.click(await registerButton());
    await userEvent.click(await screen.findByRole("button", { name: "登録" }));
    const notice = "作品ファイルは保存しました。一覧への反映に失敗しました。";
    expect(await screen.findByText(notice)).toBeInTheDocument();

    select("b.mp3");
    await waitFor(() => expect(screen.queryByText(notice)).toBeNull());
    expect(screen.queryByRole("button", { name: "一覧へ反映する" })).toBeNull();
  });

  it("登録した対象へ戻ると、反映待ちの通知がまた出る", async () => {
    const { select } = renderPreview(() => previewFor("作品"), {
      status: "pending",
      reason: "error",
    });
    await userEvent.click(await registerButton());
    await userEvent.click(await screen.findByRole("button", { name: "登録" }));
    const notice = "作品ファイルは保存しました。一覧への反映に失敗しました。";
    await screen.findByText(notice);

    select("b.mp3");
    await waitFor(() => expect(screen.queryByText(notice)).toBeNull());
    select("a.mp3");

    expect(await screen.findByText(notice)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "一覧へ反映する" })).toBeInTheDocument();
  });

  it("送信中の対象へ戻っても、登録ボタンは送信が終わるまで押せない", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { select } = renderPreview(() => previewFor("作品"), undefined, gate);
    await userEvent.click(await registerButton());
    await userEvent.click(await screen.findByRole("button", { name: "登録" }));

    select("b.mp3");
    await screen.findAllByText("b.mp3");
    expect(await registerButton()).toBeEnabled();
    select("a.mp3");

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /作品として登録/ })).toBeDisabled(),
    );
    await act(async () => release());
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /作品として登録/ })).toBeEnabled(),
    );
  });

  it("ダイアログを閉じてすぐ開き直しても、前回の入力は残らない", async () => {
    renderPreview(() => previewFor("作品"));
    await userEvent.click(await registerButton());
    const title = await screen.findByDisplayValue("作品");
    await userEvent.type(title, "追記");
    await userEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    await userEvent.click(await registerButton());

    expect(await screen.findByDisplayValue("作品")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByDisplayValue("作品追記")).toBeNull());
  });
});

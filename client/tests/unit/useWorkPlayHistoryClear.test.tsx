import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { LIBRARY_QUERY_KEYS } from "../../src/entities/library/queryKeys";
import { SMART_FOLDER_QUERY_KEYS } from "../../src/entities/smart-folder/queryKeys";
import { useWorkPlayHistoryClear } from "../../src/features/work-page/ui/useWorkPlayHistoryClear";
import { apiError, apiNoContent, mockApi } from "../helpers/api";
import { buildWork } from "../helpers/builders";
import { toastRequests } from "../helpers/toasts";
import { createTestQueryClient } from "../helpers/render";
import { providersWrapper } from "../helpers/render";

afterEach(() => vi.restoreAllMocks());

const resume = {
  variantId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  trackId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  offsetSec: 30,
};
const lastPlayedAt = "2026-06-01T21:00:00.000Z";
const lastCompletedAt = "2026-06-02T21:00:00.000Z";
const CLEAR = "DELETE /api/works/:id/play-history";
const RESTORE = "PUT /api/works/:id/play-history";

function setup(workOverrides = {}, isLoaded = false) {
  const queryClient = createTestQueryClient();
  const work = buildWork({ id: "w1", resume, lastPlayedAt, lastCompletedAt, ...workOverrides });
  queryClient.setQueryData(WORK_QUERY_KEYS.detail("w1"), work);
  const wrapper = providersWrapper({ queryClient });
  const hook = renderHook(
    ({ loaded }: { loaded: boolean }) => useWorkPlayHistoryClear(work, loaded),
    { wrapper, initialProps: { loaded: isLoaded } },
  );
  return { queryClient, ...hook };
}

describe("useWorkPlayHistoryClear", () => {
  it("履歴があり読み込まれていない作品だけ消せる", () => {
    expect(setup().result.current.canClear).toBe(true);
    expect(
      setup({ resume: null, lastPlayedAt: null, lastCompletedAt: null }).result.current.canClear,
    ).toBe(false);
    expect(setup({}, true).result.current.canClear).toBe(false);
  });

  it("聴了の日時だけがあっても消せる", () => {
    expect(setup({ resume: null, lastPlayedAt: null }).result.current.canClear).toBe(true);
  });

  it("読み込み中の理由は履歴があるときだけ出す", () => {
    expect(setup({}, true).result.current.blockedByPlayback).toBe(true);
    expect(
      setup({ resume: null, lastPlayedAt: null, lastCompletedAt: null }, true).result.current
        .blockedByPlayback,
    ).toBe(false);
    expect(setup().result.current.blockedByPlayback).toBe(false);
  });

  it("消したあとに作品が読み込まれたら元に戻すを取り下げ、押されても戻さない", async () => {
    const api = mockApi({
      [CLEAR]: { resume, lastPlayedAt, lastCompletedAt },
      [RESTORE]: apiNoContent(),
    });
    const { result, rerender } = setup();

    await act(() => result.current.clear());
    let undo: (() => void) | undefined;
    await waitFor(() => {
      undo = toastRequests().find((t) => t.actionLabel === "元に戻す")?.onAction;
      expect(undo).toBeDefined();
    });
    rerender({ loaded: true });
    await waitFor(() =>
      expect(toastRequests().some((t) => t.actionLabel === "元に戻す")).toBe(false),
    );
    act(() => undo!());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.requestsTo(RESTORE)).toHaveLength(0);
  });

  it("消している間に作品が読み込まれたら、元に戻すを出さずに消したことだけ伝える", async () => {
    let finish: (() => void) | undefined;
    mockApi({
      [CLEAR]: () =>
        new Promise(
          (resolve) => (finish = () => resolve({ resume, lastPlayedAt, lastCompletedAt })),
        ),
    });
    const { result, rerender } = setup();

    let pending: Promise<void> | undefined;
    act(() => {
      pending = result.current.clear();
    });
    await waitFor(() => expect(finish).toBeDefined());
    rerender({ loaded: true });
    await act(async () => {
      finish!();
      await pending;
    });
    const toast = toastRequests().find((t) => t.message === "再生履歴を消しました");
    expect(toast).toBeDefined();
    expect(toast!.actionLabel).toBeUndefined();
  });

  it("消している間は項目を無効にし、続けて押しても1回しか消さない", async () => {
    let finish: (() => void) | undefined;
    const api = mockApi({
      [CLEAR]: () =>
        new Promise(
          (resolve) => (finish = () => resolve({ resume, lastPlayedAt, lastCompletedAt })),
        ),
    });
    const { result } = setup();

    let pending: Promise<void> | undefined;
    act(() => {
      pending = result.current.clear();
    });
    expect(result.current.canClear).toBe(false);
    await act(() => result.current.clear());
    expect(api.requestsTo(CLEAR)).toHaveLength(1);

    await act(async () => {
      finish!();
      await pending;
    });
    expect(result.current.canClear).toBe(true);
  });

  it("消している間に画面を離れて失敗したら、エラーは出す", async () => {
    let fail: (() => void) | undefined;
    mockApi({
      [CLEAR]: () => new Promise((_resolve, reject) => (fail = () => reject(new Error("network")))),
    });
    const { result, unmount } = setup();

    let pending: Promise<void> | undefined;
    act(() => {
      pending = result.current.clear();
    });
    await waitFor(() => expect(fail).toBeDefined());
    unmount();
    fail!();
    await pending;
    await waitFor(() =>
      expect(toastRequests()).toContainEqual(
        expect.objectContaining({ message: "再生履歴を消せませんでした", variant: "error" }),
      ),
    );
  });

  it("消している間に画面を離れたら、元に戻すを出さない", async () => {
    let finish: (() => void) | undefined;
    mockApi({
      [CLEAR]: () =>
        new Promise(
          (resolve) => (finish = () => resolve({ resume, lastPlayedAt, lastCompletedAt })),
        ),
    });
    const { result, unmount } = setup();

    let pending: Promise<void> | undefined;
    act(() => {
      pending = result.current.clear();
    });
    await waitFor(() => expect(finish).toBeDefined());
    unmount();
    finish!();
    await pending;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(toastRequests().some((t) => t.actionLabel === "元に戻す")).toBe(false);
  });

  it("消すと詳細の履歴が消えトーストを出し、元に戻すで消す前の値を書き戻す", async () => {
    const history = { resume, lastPlayedAt, lastCompletedAt };
    const api = mockApi({ [CLEAR]: history, [RESTORE]: apiNoContent() });
    const { queryClient, result } = setup();

    await act(() => result.current.clear());
    await waitFor(() =>
      expect(
        queryClient.getQueryData<{ resume: unknown }>(WORK_QUERY_KEYS.detail("w1"))?.resume,
      ).toBeNull(),
    );
    await waitFor(() =>
      expect(toastRequests().map((t) => t.message)).toContain("再生履歴を消しました"),
    );
    const toast = toastRequests().find((t) => t.message === "再生履歴を消しました")!;
    expect(toast.actionLabel).toBe("元に戻す");

    act(() => toast.onAction!());
    await waitFor(() => expect(api.requestsTo(RESTORE)).toHaveLength(1));
    expect(api.requestsTo(RESTORE)[0]).toMatchObject({ params: { id: "w1" }, body: history });
    await waitFor(() =>
      expect(
        queryClient.getQueryData<{ resume: unknown }>(WORK_QUERY_KEYS.detail("w1"))?.resume,
      ).toEqual(resume),
    );
  });

  it("消す通信が失敗したら、詳細を取り直す", async () => {
    mockApi({ [CLEAR]: apiError(500, "internal") });
    const { queryClient, result } = setup();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await act(() => result.current.clear());

    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: WORK_QUERY_KEYS.detail("w1"),
        exact: true,
      }),
    );
    // サーバーで成立していた場合に備え、一覧・グループの値・件数も成功時と同じく取り直す
    expect(invalidate).toHaveBeenCalledWith({ predicate: expect.any(Function) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: LIBRARY_QUERY_KEYS.allGroups() });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: SMART_FOLDER_QUERY_KEYS.counts() });
  });

  it("元に戻せなかったときはエラーのトーストを出し、詳細を取り直す", async () => {
    mockApi({
      [CLEAR]: { resume, lastPlayedAt, lastCompletedAt },
      [RESTORE]: apiError(400, "bad_request"),
    });
    const { queryClient, result } = setup();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await act(() => result.current.clear());
    await waitFor(() =>
      expect(toastRequests().some((t) => t.actionLabel === "元に戻す")).toBe(true),
    );
    act(() => toastRequests().find((t) => t.actionLabel === "元に戻す")!.onAction!());

    await waitFor(() => expect(toastRequests().some((t) => t.variant === "error")).toBe(true));
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: WORK_QUERY_KEYS.detail("w1"),
      exact: true,
    });
  });
});

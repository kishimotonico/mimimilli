import { type ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePlayWork } from "../../src/entities/player/model/usePlayWork";
import { ApiRequestError } from "../../src/shared/api/http";
import { toaster } from "../../src/shared/ui/toaster";
import { buildWorkListItem } from "../helpers/builders";
import { createTestPlaybackService, TestPlaybackProvider } from "../helpers/playbackService";
import { queueWork } from "../helpers/playQueueFixtures";
import { toastRequests } from "../helpers/toasts";

function setup() {
  const playback = createTestPlaybackService();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <TestPlaybackProvider service={playback.service}>{children}</TestPlaybackProvider>
  );
  return { playback, actions: renderHook(() => usePlayWork(), { wrapper }).result.current };
}

afterEach(() => {
  toaster.dismiss();
  vi.clearAllMocks();
});

describe("usePlayWork", () => {
  it("展開に失敗したら、再生と追加で分けてトーストで知らせる", async () => {
    const { playback, actions } = setup();
    playback.expandWorks.mockRejectedValue(new Error("boom"));

    await actions.playWork(buildWorkListItem({ id: "w1" }));
    expect(toastRequests().map((toast) => toast.message)).toEqual(["作品の再生に失敗しました"]);
    toaster.dismiss();

    await actions.enqueueRefs([{ kind: "work", workId: "w1" }], "end");
    expect(toastRequests().map((toast) => toast.message)).toEqual(["キューへの追加に失敗しました"]);
  });

  it("root の再設定中で展開できなかったときはトーストを出さない", async () => {
    const { playback, actions } = setup();
    playback.expandWorks.mockRejectedValueOnce(
      new ApiRequestError(409, "root_reconfiguring", "再設定中です"),
    );

    await actions.playWork(buildWorkListItem({ id: "w1" }));

    expect(toastRequests()).toEqual([]);
  });

  it("鳴らせない作品の再生は展開を頼まない", async () => {
    const { playback, actions } = setup();

    await actions.resumeWork(buildWorkListItem({ id: "w1", status: "missing" }));

    expect(playback.expandWorks).not.toHaveBeenCalled();
  });

  it("入れられなかった作品があれば、その数をトーストで知らせる", async () => {
    const { playback, actions } = setup();
    playback.serve([queueWork(1, 1)]);
    const items = ["work-1", "work-8", "work-9"].map((workId) => ({
      kind: "work" as const,
      workId,
    }));

    await actions.enqueueRefs(items, "end");
    expect(toastRequests().map((toast) => toast.message)).toEqual([
      "2件はキューに入れられませんでした",
    ]);
    toaster.dismiss();

    await actions.enqueueRefs(items.slice(1), "end");
    expect(toastRequests().map((toast) => toast.message)).toEqual([
      "2件はキューに入れられませんでした",
    ]);
  });
});

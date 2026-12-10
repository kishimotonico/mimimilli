import { type ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePlayWork } from "../../src/entities/player/model/usePlayWork";
import { toaster } from "../../src/shared/ui/toaster";
import { buildWorkListItem } from "../helpers/builders";
import { createTestPlaybackService, TestPlaybackProvider } from "../helpers/playbackService";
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
  it("準備に失敗したらトーストで知らせる", async () => {
    const { playback, actions } = setup();
    playback.prepareWork.mockRejectedValueOnce(new Error("boom"));

    await actions.playWork(buildWorkListItem({ id: "w1" }));

    expect(toastRequests().map((toast) => toast.message)).toEqual(["作品の再生に失敗しました"]);
  });

  it("鳴らせない作品は準備を頼まない", async () => {
    const { playback, actions } = setup();

    await actions.resumeWork(buildWorkListItem({ id: "w1", status: "missing" }));

    expect(playback.prepareWork).not.toHaveBeenCalled();
  });
});

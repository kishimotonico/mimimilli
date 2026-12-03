import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WorkPageActions } from "../../src/features/library/ui/preview/WorkPageActions";
import type { BookmarkWorkMutation } from "../../src/entities/work/model/workMutations";
import { buildWork } from "../helpers/builders";

afterEach(() => cleanup());

function makeBookmarkMutation(overrides: Partial<BookmarkWorkMutation> = {}) {
  return {
    isPending: false,
    error: null,
    reset: vi.fn(),
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    ...overrides,
  } as unknown as BookmarkWorkMutation;
}

function renderActions(
  props: Partial<React.ComponentProps<typeof WorkPageActions>> = {},
  bookmarkMutation = makeBookmarkMutation(),
) {
  const onOpenFiles = vi.fn();
  const onUnregister = vi.fn();
  const onClearHistory = vi.fn();
  render(
    <WorkPageActions
      work={buildWork({ id: "w1", bookmarked: false })}
      bookmarkMutation={bookmarkMutation}
      onOpenFiles={onOpenFiles}
      onUnregister={onUnregister}
      onClearHistory={onClearHistory}
      canClearHistory
      {...props}
    />,
  );
  return { bookmarkMutation, onOpenFiles, onUnregister, onClearHistory };
}

describe("WorkPageActions", () => {
  it("♡で mutation.mutate を呼ぶ", () => {
    const { bookmarkMutation } = renderActions();
    fireEvent.click(screen.getByRole("button", { name: "ブックマークに追加" }));
    expect(bookmarkMutation.mutate).toHaveBeenCalledWith({ workId: "w1", bookmarked: true });
  });

  it("ブックマーク更新失敗時に mutation.error をインライン表示する", () => {
    renderActions({}, makeBookmarkMutation({ error: new Error("boom") }));
    expect(screen.getByRole("alert")).toHaveTextContent("ブックマークを更新できませんでした。");
  });

  it("フォルダーのボタンで onOpenFiles を呼ぶ", () => {
    const { onOpenFiles } = renderActions();
    fireEvent.click(screen.getByRole("button", { name: "ファイルで開く" }));
    expect(onOpenFiles).toHaveBeenCalledTimes(1);
  });

  it("…メニューは先頭に再生履歴を消す、区切りの下に登録解除を並べ、選ぶとそれぞれのハンドラを呼ぶ", async () => {
    const { onUnregister, onClearHistory } = renderActions();
    await userEvent.click(screen.getByRole("button", { name: "その他" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "再生履歴を消す",
      "登録解除",
    ]);
    expect(screen.getByRole("separator")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "再生履歴を消す" }));
    expect(onClearHistory).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "その他" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "登録解除" }));
    expect(onUnregister).toHaveBeenCalledTimes(1);
  });

  it("プレイヤーに読み込まれているときは無効で、理由を項目に添える", async () => {
    renderActions({ canClearHistory: false, historyBlockedByPlayback: true });
    await userEvent.click(screen.getByRole("button", { name: "その他" }));
    const item = screen.getByRole("menuitem", { name: /再生履歴を消す/ });
    expect(item).toHaveAttribute("aria-disabled", "true");
    expect(item).toHaveTextContent("再生中は消せません");
  });

  it("消せる履歴が無いときは再生履歴を消すが無効で、押しても呼ばない", async () => {
    const { onClearHistory } = renderActions({ canClearHistory: false });
    await userEvent.click(screen.getByRole("button", { name: "その他" }));
    const item = screen.getByRole("menuitem", { name: "再生履歴を消す" });
    expect(item).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(item);
    expect(onClearHistory).not.toHaveBeenCalled();
  });
});

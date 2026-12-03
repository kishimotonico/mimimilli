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
  render(
    <WorkPageActions
      work={buildWork({ id: "w1", bookmarked: false })}
      bookmarkMutation={bookmarkMutation}
      onOpenFiles={onOpenFiles}
      onUnregister={onUnregister}
      {...props}
    />,
  );
  return { bookmarkMutation, onOpenFiles, onUnregister };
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

  it("…メニューには登録解除だけがあり、選ぶと onUnregister を呼ぶ", async () => {
    const { onUnregister } = renderActions();
    await userEvent.click(screen.getByRole("button", { name: "その他" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["登録解除"]);
    await userEvent.click(screen.getByRole("menuitem", { name: "登録解除" }));
    expect(onUnregister).toHaveBeenCalledTimes(1);
  });
});

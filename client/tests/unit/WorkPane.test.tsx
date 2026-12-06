import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WorkPane } from "../../src/features/library/ui/preview/WorkPane";
import { buildWork } from "../helpers/builders";

vi.mock("../../src/entities/player/model/usePlayWork", () => ({
  usePlayWork: () => ({ playWork: vi.fn(), resumeWork: vi.fn() }),
}));
vi.mock("../../src/entities/player/model/usePlayerActions", () => ({
  usePlayerActions: () => ({ playFile: vi.fn(), togglePlay: vi.fn() }),
}));
vi.mock(import("../../src/features/library/ui/preview/WorkTags"), () => ({
  WorkTags: () => <div data-testid="tags" />,
}));
vi.mock(import("../../src/features/library/ui/preview/WorkTrackList"), () => ({
  WorkTrackList: () => <div data-testid="track-list" />,
}));
vi.mock("../../src/entities/settings/useSettingsQuery", () => ({
  useRootFolder: () => "/library",
}));

afterEach(() => cleanup());

function renderPane(title = "作品タイトル") {
  const onOpenWorkPage = vi.fn();
  render(
    <WorkPane
      work={buildWork({ title })}
      playingTrackIndex={null}
      bookmarkMutation={
        {
          isPending: false,
          error: null,
          reset: vi.fn(),
          mutate: vi.fn(),
        } as unknown as React.ComponentProps<typeof WorkPane>["bookmarkMutation"]
      }
      deleteMutation={
        { isPending: false, error: null, mutateAsync: vi.fn() } as unknown as React.ComponentProps<
          typeof WorkPane
        >["deleteMutation"]
      }
      onTagClick={vi.fn()}
      onOpenWorkPage={onOpenWorkPage}
      prepareUnregister={() => () => {}}
    />,
  );
  return { onOpenWorkPage };
}

describe("WorkPane（見るだけの右ペイン）", () => {
  it("タイトルのリンクと「作品ページ」ボタンが作品ページへ移る", () => {
    const { onOpenWorkPage } = renderPane();
    fireEvent.click(screen.getByRole("button", { name: "作品タイトル" }));
    fireEvent.click(screen.getByRole("button", { name: "作品ページ" }));
    expect(onOpenWorkPage).toHaveBeenCalledTimes(2);
  });

  it("編集の入口（作品を編集・タグを編集・全画面へ展開・その他）を持たない", () => {
    renderPane();
    for (const name of ["作品を編集", "タグを編集", "全画面へ展開", "その他"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  it("長いタイトルの段階をクラスで表す", () => {
    renderPane("あ".repeat(57));
    expect(screen.getByRole("heading", { level: 2 })).toHaveClass("is-xlong");
  });
});

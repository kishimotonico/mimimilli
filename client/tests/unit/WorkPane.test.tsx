import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../helpers/render";
import { WorkPane } from "../../src/features/library/ui/WorkPane";
import { buildWork } from "../helpers/builders";

vi.mock("../../src/entities/player/model/usePlayWork", () => ({
  usePlayWork: () => ({
    playWork: vi.fn(),
    resumeWork: vi.fn(),
    playTrack: vi.fn(),
    enqueueWorks: vi.fn(),
    enqueueTrack: vi.fn(),
    playFiles: vi.fn(),
  }),
}));
vi.mock("../../src/entities/player/model/PlaybackServiceProvider", () => ({
  usePlaybackService: () => ({ enqueue: vi.fn(), togglePlay: vi.fn() }),
}));
const workTagsProps = vi.hoisted(() => [] as object[]);
vi.mock(import("../../src/widgets/work-detail/ui/WorkTags"), () => ({
  WorkTags: (props: object) => {
    workTagsProps.push(props);
    return <div data-testid="tags" />;
  },
}));
vi.mock(import("../../src/widgets/work-detail/ui/WorkTrackList"), () => ({
  WorkTrackList: () => <div data-testid="track-list" />,
}));
vi.mock("../../src/entities/settings/useSettingsQuery", () => ({
  useRootFolder: () => "/library",
}));

afterEach(() => cleanup());

function renderPane(title = "作品タイトル") {
  const onOpenWorkPage = vi.fn();
  renderWithProviders(
    <WorkPane
      work={buildWork({ title })}
      playingTrackId={null}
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

  // タグの「外す」「追加」の入口は WorkTags が editing を受け取ったときだけ出す（WorkTags.test.tsx が
  // editing なしでは出ないことを見ている）。ここでは右ペインが editing を渡さないことを見る
  it("タグ列へ編集の操作（editing）を渡さない", () => {
    renderPane();
    expect(workTagsProps.at(-1)).toBeDefined();
    expect(workTagsProps.at(-1)).not.toHaveProperty("editing");
  });
});

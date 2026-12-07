import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LibraryRoute } from "../../src/entities/navigation/model/appRoute";
import WorksEmptyState from "../../src/features/library/ui/WorksEmptyState";
import { queryOf } from "../helpers/queries";
import { buildWorksView } from "./fixtures/libraryNav";

function renderEmpty(
  library: Partial<LibraryRoute>,
  handlers: {
    onClearSearch?: () => void;
    onSearchInAll?: () => void;
    onClearTags?: () => void;
  } = {},
) {
  const view = buildWorksView(library);
  return render(
    <WorksEmptyState
      variant="list"
      view={view}
      onClearSearch={handlers.onClearSearch ?? vi.fn()}
      onSearchInAll={handlers.onSearchInAll ?? vi.fn()}
      onClearTags={handlers.onClearTags ?? vi.fn()}
    />,
  );
}

describe("WorksEmptyState", () => {
  it("お気に入りが0件のとき文脈付きの案内を1行添える（条件の形で判定）", () => {
    renderEmpty({ folderId: "fav" });
    expect(
      screen.getByText("作品をブックマークするとお気に入りに表示されます"),
    ).toBeInTheDocument();
  });

  it("エラー一覧が0件のとき文脈付きの案内を1行添える（条件が hasError だけ）", () => {
    renderEmpty({ folderId: "error" });
    expect(
      screen.getByText(
        "元ファイルが見つからない・メタデータの読み込みに失敗した作品はここに表示されます",
      ),
    ).toBeInTheDocument();
  });

  it("選択中フィルタが原因の0件では専用メッセージを出す", () => {
    renderEmpty({ query: queryOf({ tags: ["タグ"] }) });
    expect(screen.getByText("選択中の絞り込みに一致する作品はありません")).toBeInTheDocument();
  });

  it("キーワードが原因の0件で検索クリアボタンを出す", async () => {
    const onClearSearch = vi.fn();
    renderEmpty({ query: queryOf({ q: "ASMR" }) }, { onClearSearch });

    await userEvent.setup().click(screen.getByRole("button", { name: "検索をクリア" }));
    expect(onClearSearch).toHaveBeenCalledTimes(1);
  });

  it("チップ絞り込みが原因の0件では「絞り込みをすべてクリア」を出す", async () => {
    const onClearTags = vi.fn();
    renderEmpty({ query: queryOf({ tags: ["タグ"] }) }, { onClearTags });

    await userEvent.setup().click(screen.getByRole("button", { name: "絞り込みをすべてクリア" }));
    expect(onClearTags).toHaveBeenCalledTimes(1);
  });

  it("「すべて」以外でチップがあるとき「『すべて』で探す」を出し、押すと searchInAll を呼ぶ", async () => {
    const onSearchInAll = vi.fn();
    renderEmpty(
      { folderId: "fav", query: { ...queryOf({ tags: ["タグ"] }), bookmarked: true } },
      { onSearchInAll },
    );

    await userEvent.setup().click(screen.getByRole("button", { name: "「すべて」で探す" }));
    expect(onSearchInAll).toHaveBeenCalledTimes(1);
  });

  it("検索語だけでも「『すべて』で探す」を出す", () => {
    renderEmpty({ folderId: "fav", query: { ...queryOf({ q: "雨" }), bookmarked: true } });
    expect(screen.getByRole("button", { name: "「すべて」で探す" })).toBeInTheDocument();
  });

  it("「すべて」自身では「『すべて』で探す」を出さない", () => {
    renderEmpty({ folderId: "all", query: queryOf({ tags: ["タグ"] }) });
    expect(screen.queryByRole("button", { name: "「すべて」で探す" })).toBeNull();
  });

  it("絞り込みが無い0件では「『すべて』で探す」を出さない", () => {
    renderEmpty({ folderId: "fav" });
    expect(screen.queryByRole("button", { name: "「すべて」で探す" })).toBeNull();
  });
});

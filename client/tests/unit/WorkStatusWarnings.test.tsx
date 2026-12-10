import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Work } from "@mimimilli/shared";
import { emptyDlsiteState, workspacePath } from "@mimimilli/shared";
import { WorkStatusWarnings } from "../../src/widgets/work-detail/ui/WorkStatusWarnings";

function makeWork(overrides: Partial<Work> = {}): Work {
  return {
    id: "w1",
    title: "作品",
    cover: null,
    coverKind: "none",
    coverImage: null,
    status: "ok",
    placementKind: "folder",
    physicalPath: "/lib/w1",
    relativePath: workspacePath("w1"),
    totalDurationSec: 120,
    addedAt: "2025-01-01T00:00:00.000Z",
    errorMessage: null,
    urls: [],
    tags: [],
    bookmarked: false,
    lastPlayedAt: null,
    lastCompletedAt: null,
    dlsite: emptyDlsiteState(),
    defaultVariantId: null,
    createdAt: null,
    variants: [],
    resume: null,
    ...overrides,
  };
}

describe("WorkStatusWarnings", () => {
  it("missing状態では登録解除・ファイルで開くボタンを表示し、それぞれonDelete・onOpenFilesを呼ぶ", () => {
    const onDelete = vi.fn();
    const onOpenFiles = vi.fn();
    render(
      <WorkStatusWarnings
        work={makeWork({ status: "missing" })}
        surface="page"
        onDelete={onDelete}
        onOpenFiles={onOpenFiles}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "登録解除" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "ファイルで開く" }));
    expect(onOpenFiles).toHaveBeenCalledTimes(1);
  });

  it("error状態でも登録解除・ファイルで開くボタンを表示する（missingと導線を統一）", () => {
    const onDelete = vi.fn();
    const onOpenFiles = vi.fn();
    render(
      <WorkStatusWarnings
        work={makeWork({ status: "error", errorMessage: "boom" })}
        surface="page"
        onDelete={onDelete}
        onOpenFiles={onOpenFiles}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "登録解除" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "ファイルで開く" }));
    expect(onOpenFiles).toHaveBeenCalledTimes(1);
  });

  it("フォルダー名からRJコードを検出できるときは保存を促す", () => {
    render(
      <WorkStatusWarnings
        work={makeWork({ physicalPath: "/lib/RJ123456_作品" })}
        surface="page"
        onDelete={vi.fn()}
        onOpenFiles={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        "フォルダー名から RJ123456 を検出しました。情報欄のDLsiteからコードを保存すると確定します",
      ),
    ).toBeInTheDocument();
  });

  it("フォルダー名から検出できないときは未検出文面を出し、右ペインでは情報欄が作品ページにあると添える", () => {
    render(
      <WorkStatusWarnings
        work={makeWork()}
        surface="pane"
        onDelete={vi.fn()}
        onOpenFiles={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        "フォルダー名からRJコードを自動検出できませんでした。作品ページの情報欄のDLsiteからRJコードを入力して取得するか、連携しない設定にできます。",
      ),
    ).toBeInTheDocument();
  });
});

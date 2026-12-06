// プレビューの読み込みエラー表示は、エラーになった src のインスタンスにだけ結びつく。
import { createElement } from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WorkspaceMedia } from "../../src/features/files/ui/FilePreviewMedia";
import { buildFsEntry } from "../helpers/builders";

afterEach(cleanup);

function media(path: string) {
  return createElement(WorkspaceMedia, {
    entry: buildFsEntry({ path, fileType: "image", mediaKind: "image" }),
    kind: "image",
    preview: { kind: "available" },
    isRegisteredWork: false,
  });
}

describe("WorkspaceMedia の読み込みエラー", () => {
  it("エラーの画像から別の画像へ移って戻ると、元の画像を読み直す", () => {
    const { rerender } = render(media("a.png"));
    fireEvent.error(screen.getByRole("button", { name: "画像を拡大表示" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();

    rerender(media("b.png"));
    rerender(media("a.png"));

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "画像を拡大表示" })).toBeInTheDocument();
  });
});

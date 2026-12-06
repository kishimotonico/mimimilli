import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LibraryStatsFoot } from "../../src/features/library/ui/LibrarySidebarStats";

afterEach(cleanup);

describe("LibraryStatsFoot", () => {
  it("ライブラリ統計をサイドバー最下部に表示する", () => {
    render(
      <LibraryStatsFoot
        stats={{ status: "ready", count: 12, trackCount: 34, durationSec: 3661 }}
      />,
    );

    expect(screen.getByText(/12作品.*34トラック/)).toBeInTheDocument();
  });

  it("統計取得に失敗した場合はエラー文言を表示し、取得中は何も出さない", () => {
    const { container, rerender } = render(<LibraryStatsFoot stats={{ status: "error" }} />);
    expect(screen.getByText("統計の取得に失敗しました")).toBeInTheDocument();

    rerender(<LibraryStatsFoot stats={{ status: "loading" }} />);
    expect(container).toBeEmptyDOMElement();
  });
});

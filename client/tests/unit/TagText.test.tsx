import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import TagText from "../../src/shared/ui/TagText";
import { TooltipHostWrapper } from "../helpers/tooltip";

describe("TagText", () => {
  it("タグの文字列をそのまま書く（prefix をラベルにしない）。選んでコピーしても文字列は変わらない", () => {
    const { container } = render(<TagText tag="cv/霧島レイ" prefixColor="var(--cv-color)" />);

    expect(container.textContent).toBe("cv/霧島レイ");
  });

  it("prefix は渡された色で、スラッシュは薄い専用の要素（文字列に空白は入れない）。値の中のスラッシュも同じ", () => {
    const { container } = render(<TagText tag="cv/a/b" prefixColor="var(--cv-color)" />);

    const prefix = container.querySelector<HTMLElement>(".mll-tt__pf")!;
    expect(prefix.textContent).toBe("cv");
    expect(prefix.style.color).toBe("var(--cv-color)");
    expect([...container.querySelectorAll(".mll-tt__sl")].map((el) => el.textContent)).toEqual([
      "/",
      "/",
    ]);
    expect(container.textContent).toBe("cv/a/b");
  });

  it("色が無い prefix は --ink-1。prefix の無いタグは値だけ", () => {
    const { container } = render(
      <>
        <TagText tag="x/y" />
        <TagText tag="癒し" />
      </>,
    );

    expect(container.querySelector<HTMLElement>(".mll-tt__pf")!.style.color).toBe("var(--ink-1)");
    expect(container.querySelectorAll(".mll-tt__pf")).toHaveLength(1);
    expect(container.textContent).toBe("x/y癒し");
  });

  it("パターンの * は専用の要素で、文字列は cv/* のまま", () => {
    const { container } = render(<TagText tag="cv/*" />, { wrapper: TooltipHostWrapper });

    expect(container.querySelector(".mll-tt__star")!.textContent).toBe("*");
    expect(container.textContent).toBe("cv/*");
  });

  it("maxChars で省く。prefix と最後の段は残り、title に全文を出す", () => {
    const tag = "aa/bb/cc/dd/ee/ff/最後の段";
    const { container } = render(<TagText tag={tag} maxChars={16} />);

    expect(container.textContent).toBe("aa/bb/…/最後の段");
    expect(screen.getByTitle(tag)).toBeInTheDocument();
    expect(container.querySelector(".mll-tt__el")!.textContent).toBe("…");
  });
});

import { Profiler } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import CoverImg from "../../src/entities/work/ui/CoverImg";

afterEach(cleanup);

const cover = (version: string) => ({ image: "cover.jpg", version }) as never;

function renderObserved(element: (id: string, version: string) => React.ReactElement) {
  const commits: boolean[] = [];
  let root: HTMLElement | undefined;
  const wrap = (id: string, version: string) => (
    <Profiler
      id="cover"
      onRender={() => {
        if (root) commits.push(root.querySelector("img") !== null);
      }}
    >
      {element(id, version)}
    </Profiler>
  );
  const view = render(wrap("a", "v1"));
  root = view.container;
  commits.length = 0;
  return {
    root: view.container,
    commits,
    rerender: (id: string, version: string) => view.rerender(wrap(id, version)),
  };
}

describe("CoverImg", () => {
  it("URL が同じでも、カバーの画像ファイルが替わったら読み直す", () => {
    const view = render(
      <CoverImg id="a" title="作品" cover={{ image: "cover.jpg", version: "v1" } as never} />,
    );
    fireEvent.error(view.container.querySelector("img")!);
    expect(view.container.querySelector("img")).toBeNull();

    view.rerender(
      <CoverImg id="a" title="作品" cover={{ image: "jacket.png", version: "v1" } as never} />,
    );

    expect(view.container.querySelector("img")).not.toBeNull();
  });

  it("読み込みに失敗するとプレースホルダーを出す", () => {
    const { root } = renderObserved((id, version) => (
      <CoverImg id={id} title="作品" cover={cover(version)} />
    ));
    fireEvent.error(root.querySelector("img")!);
    expect(root.querySelector("img")).toBeNull();
  });

  it("別の作品へ替わった最初の描画から、前のエラー状態を引き継がず画像を出す", () => {
    const { root, commits, rerender } = renderObserved((id, version) => (
      <CoverImg id={id} title="作品" cover={cover(version)} />
    ));
    fireEvent.error(root.querySelector("img")!);
    commits.length = 0;

    act(() => rerender("b", "v1"));

    expect(commits.length).toBeGreaterThan(0);
    expect(commits.every(Boolean)).toBe(true);
  });

  it("A が失敗したあと B を経て A に戻ったら、A を読み直す", () => {
    const { root, rerender } = renderObserved((id, version) => (
      <CoverImg id={id} title="作品" cover={cover(version)} />
    ));
    fireEvent.error(root.querySelector("img")!);
    expect(root.querySelector("img")).toBeNull();

    act(() => rerender("b", "v1"));
    expect(root.querySelector("img")).not.toBeNull();
    act(() => rerender("a", "v1"));

    expect(root.querySelector("img")).not.toBeNull();
  });

  it("同じ作品でカバーの世代が替わった最初の描画から、画像を出す", () => {
    const { root, commits, rerender } = renderObserved((id, version) => (
      <CoverImg id={id} title="作品" cover={cover(version)} />
    ));
    fireEvent.error(root.querySelector("img")!);
    commits.length = 0;

    act(() => rerender("a", "v2"));

    expect(commits.length).toBeGreaterThan(0);
    expect(commits.every(Boolean)).toBe(true);
  });
});

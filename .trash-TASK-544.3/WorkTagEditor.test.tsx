import type { ReactElement } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Work } from "@mimimilli/shared";
import type { WorkTagMutation } from "../../src/entities/work/model/workMutations";
import { WorkTagEditor } from "../../src/features/library/ui/preview/WorkTagEditor";
import GlobalToast from "../../src/app/ui/GlobalToast";
import { ApiRequestError } from "../../src/shared/api/http";
import { mockApi } from "../helpers/api";
import { buildSettings, buildWork } from "../helpers/builders";
import { getResizeObservers } from "./setup";

function renderWithToast(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrap = (node: ReactElement) => (
    <QueryClientProvider client={queryClient}>
      {node}
      <GlobalToast />
    </QueryClientProvider>
  );
  const view = render(wrap(ui));
  return {
    ...view,
    rerenderWithToast: (next: ReactElement) => view.rerender(wrap(next)),
  };
}

function makeWork(overrides: Parameters<typeof buildWork>[0] = {}): Work {
  return buildWork({
    id: "w1",
    physicalPath: "/lib/w1",
    totalDurationSec: 120,
    tags: ["ASMR"],
    ...overrides,
  });
}

function makeTagMutation(overrides: Partial<WorkTagMutation> = {}): WorkTagMutation {
  return {
    isPending: false,
    error: null,
    reset: vi.fn(),
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    ...overrides,
  } as WorkTagMutation;
}

beforeEach(() => {
  mockApi({ "GET /api/settings": buildSettings(), "GET /api/tag-prefixes": [] });
});

const BROKEN_SOURCE_MESSAGE =
  "作品情報ファイルが壊れているため編集できません。表示は前回スキャン時点の内容です。";

describe("WorkTagEditor", () => {
  it("タグ保存に失敗すると共通トースト（error variant・手動クローズ）で案内する", async () => {
    renderWithToast(
      <WorkTagEditor
        work={makeWork()}
        tagSuggestions={[]}
        addTagMutation={makeTagMutation({ error: new Error("network") })}
        removeTagMutation={makeTagMutation()}
        expanded
      />,
    );

    expect(await screen.findByText("タグを保存できませんでした。")).toBeInTheDocument();
  });

  it("parse_error のあと role=alert を出し追加入力を無効にする", async () => {
    renderWithToast(
      <WorkTagEditor
        work={makeWork()}
        tagSuggestions={[]}
        addTagMutation={makeTagMutation({
          error: new ApiRequestError(502, "parse_error", BROKEN_SOURCE_MESSAGE),
        })}
        removeTagMutation={makeTagMutation()}
        expanded
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(BROKEN_SOURCE_MESSAGE);
    const button = screen.getByRole("button", { name: "タグを追加" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).not.toBeDisabled();
    const user = userEvent.setup();
    await user.click(button);
    await user.keyboard("{Enter}");
    await user.keyboard("[Space]");
    expect(button).toHaveFocus();
    expect(screen.queryByRole("combobox", { name: "追加するタグ" })).toBeNull();
    expect(screen.queryByText("タグを保存できませんでした。")).toBeNull();
  });

  it("conflict のあと role=alert を出し追加入力を disabled にする", () => {
    const message = "作品情報ファイルが見つからないため編集できません。";
    renderWithToast(
      <WorkTagEditor
        work={makeWork()}
        tagSuggestions={[]}
        addTagMutation={makeTagMutation()}
        removeTagMutation={makeTagMutation({
          error: new ApiRequestError(409, "conflict", message),
        })}
        expanded
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: "タグを追加" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("作品が切り替わると disabled を解除する", () => {
    const work = makeWork();
    const errorMutation = makeTagMutation({
      error: new ApiRequestError(502, "parse_error", BROKEN_SOURCE_MESSAGE),
    });
    const { rerenderWithToast } = renderWithToast(
      <WorkTagEditor
        work={work}
        tagSuggestions={[]}
        addTagMutation={errorMutation}
        removeTagMutation={makeTagMutation()}
        expanded
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(BROKEN_SOURCE_MESSAGE);

    rerenderWithToast(
      <WorkTagEditor
        work={makeWork({ id: "w2" })}
        tagSuggestions={[]}
        addTagMutation={errorMutation}
        removeTagMutation={makeTagMutation()}
        expanded
      />,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "タグを追加" })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("閲覧 Work が再取得されると disabled を解除する", () => {
    const work = makeWork();
    const errorMutation = makeTagMutation({
      error: new ApiRequestError(502, "parse_error", BROKEN_SOURCE_MESSAGE),
    });
    const { rerenderWithToast } = renderWithToast(
      <WorkTagEditor
        work={work}
        tagSuggestions={[]}
        addTagMutation={errorMutation}
        removeTagMutation={makeTagMutation()}
        expanded
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(BROKEN_SOURCE_MESSAGE);

    rerenderWithToast(
      <WorkTagEditor
        work={{ ...work, tags: [...work.tags] }}
        tagSuggestions={[]}
        addTagMutation={errorMutation}
        removeTagMutation={makeTagMutation()}
        expanded
      />,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "タグを追加" })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("ペイン幅が320pxをまたいでも開いている入力欄は閉じるまで切り替わらない", async () => {
    const user = userEvent.setup();
    renderWithToast(
      <div className="mle-prv__meta" data-testid="tag-pane">
        <WorkTagEditor
          work={makeWork()}
          tagSuggestions={[]}
          addTagMutation={makeTagMutation()}
          removeTagMutation={makeTagMutation()}
        />
      </div>,
    );
    const pane = screen.getByTestId("tag-pane");
    const measure = vi.spyOn(pane, "getBoundingClientRect");
    const observer = getResizeObservers().find((item) => item.getObserved().includes(pane));
    if (!observer) throw new Error("tag-pane の ResizeObserver が見つからない");
    const resize = (width: number) => {
      const rect = new DOMRect(0, 0, width, 100);
      measure.mockReturnValue(rect);
      act(() => observer.flush([{ target: pane, contentRect: rect }]));
    };
    const trigger = () => screen.getByRole("button", { name: "タグを追加" });
    const input = () => screen.getByRole("combobox", { name: "追加するタグ" });

    resize(200);
    const button = trigger();
    await user.click(button);
    const inline = input();
    expect(pane).toContainElement(inline);
    expect(inline).toHaveFocus();
    expect(button).toHaveAttribute("aria-expanded", "true");
    resize(400);
    expect(input()).toBe(inline);
    expect(trigger()).toBe(button);
    await user.keyboard("{Escape}");
    expect(inline).not.toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(trigger()).toHaveFocus();

    await user.click(trigger());
    const floating = input();
    expect(pane).not.toContainElement(floating);
    await waitFor(() => expect(floating).toHaveFocus());
    resize(200);
    expect(input()).toBe(floating);
  });

  it("インラインの入力欄は、外へのフォーカス移動と外の pointerdown で閉じる", async () => {
    const user = userEvent.setup();
    renderWithToast(
      <>
        <div className="mle-prv__meta" data-testid="tag-pane">
          <WorkTagEditor
            work={makeWork()}
            tagSuggestions={[]}
            addTagMutation={makeTagMutation()}
            removeTagMutation={makeTagMutation()}
          />
        </div>
        <button type="button">外</button>
      </>,
    );
    const pane = screen.getByTestId("tag-pane");
    const measure = vi.spyOn(pane, "getBoundingClientRect");
    const observer = getResizeObservers().find((item) => item.getObserved().includes(pane));
    if (!observer) throw new Error("tag-pane の ResizeObserver が見つからない");
    const rect = new DOMRect(0, 0, 200, 100);
    measure.mockReturnValue(rect);
    act(() => observer.flush([{ target: pane, contentRect: rect }]));
    const input = () => screen.queryByRole("combobox", { name: "追加するタグ" });

    await user.click(screen.getByRole("button", { name: "タグを追加" }));
    expect(input()).toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole("button", { name: "外" })).toHaveFocus();
    expect(input()).toBeNull();

    await user.click(screen.getByRole("button", { name: "タグを追加" }));
    expect(input()).toBeInTheDocument();
    await user.pointer({ keys: "[MouseLeft]", target: document.body });
    expect(input()).toBeNull();
  });
});

describe("タグ削除の取り消しトースト", () => {
  function renderUndoable(add: WorkTagMutation) {
    return renderWithToast(
      <WorkTagEditor
        work={makeWork({ tags: ["asmr"] })}
        tagSuggestions={[]}
        addTagMutation={add}
        removeTagMutation={makeTagMutation({ mutateAsync: vi.fn(async () => undefined) as never })}
        expanded
      />,
    );
  }
  const removeAndGetUndo = async () => {
    fireEvent.click(await screen.findByRole("button", { name: /を削除$/ }));
    return screen.findByRole("button", { name: "元に戻す" });
  };

  it("取り消しが失敗したら、エラーと並んで「元に戻す」が再び出て、押すと再試行できる", async () => {
    const mutateAsync = vi
      .fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(undefined);
    renderUndoable(makeTagMutation({ mutateAsync: mutateAsync as never, error: null }));

    fireEvent.click(await removeAndGetUndo());
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    // 閉じ中の元のトーストが消え、出し直されたトーストだけになるのを待つ
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    fireEvent.click(await screen.findByRole("button", { name: "元に戻す" }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(2));
  });

  it("別のタグの保存中に押しても取り消しは失われず、トーストが再び出て、保存後に押すと戻る", async () => {
    const addTagMutateAsync = vi.fn(async () => undefined) as never;
    const element = (removePending: boolean) => (
      <WorkTagEditor
        work={makeWork({ tags: ["asmr"] })}
        tagSuggestions={[]}
        addTagMutation={makeTagMutation({ mutateAsync: addTagMutateAsync })}
        removeTagMutation={makeTagMutation({
          isPending: removePending,
          mutateAsync: vi.fn(async () => undefined) as never,
        })}
        expanded
      />
    );
    const { rerenderWithToast } = renderWithToast(element(false));
    const undo = await removeAndGetUndo();

    rerenderWithToast(element(true));
    fireEvent.click(undo);
    expect(addTagMutateAsync).not.toHaveBeenCalled();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    const reissued = await screen.findByRole("button", { name: "元に戻す" });
    expect(reissued).not.toBe(undo);

    rerenderWithToast(element(false));
    fireEvent.click(reissued);
    await waitFor(() => expect(addTagMutateAsync).toHaveBeenCalledTimes(1));
  });

  it("再レンダーしてもトーストは作り直されない", async () => {
    const { rerenderWithToast } = renderUndoable(makeTagMutation());
    const undo = await removeAndGetUndo();

    rerenderWithToast(
      <WorkTagEditor
        work={makeWork({ tags: ["asmr"] })}
        tagSuggestions={[]}
        addTagMutation={makeTagMutation()}
        removeTagMutation={makeTagMutation({ mutateAsync: vi.fn(async () => undefined) as never })}
        expanded
      />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(screen.getByRole("button", { name: "元に戻す" })).toBe(undo);
  });
});

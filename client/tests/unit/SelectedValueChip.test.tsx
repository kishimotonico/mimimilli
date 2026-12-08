import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EMPTY_QUERY } from "@mimimilli/shared";
import SelectedValueChip from "../../src/features/library/ui/SelectedValueChip";
import { groupsQueryOf, mockApi } from "../helpers/api";
import { buildGroupValueItem } from "../helpers/builders";
import { queryOf } from "../helpers/queries";
import { createTestQueryClient } from "../helpers/render";
import { buildNavActions, buildReadyState } from "./fixtures/libraryNav";
import { LibraryNavigationStub } from "./fixtures/LibraryNavigationStub";
import { clearResizeObservers, flushAllResizeObservers, mockElementSize } from "./setup";

beforeEach(() => {
  mockApi({ "GET /api/tag-prefixes": [] });
});

afterEach(() => {
  cleanup();
  clearResizeObservers();
});

function renderChip(
  selected: React.ComponentProps<typeof SelectedValueChip>["selected"],
  query = EMPTY_QUERY,
) {
  const actions = buildNavActions();
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <div className="mle-app">
        <LibraryNavigationStub state={buildReadyState({ folderId: "by-cv" })} actions={actions}>
          <SelectedValueChip
            selected={selected}
            tagPrefixes={[]}
            query={query}
            definition={EMPTY_QUERY}
          />
        </LibraryNavigationStub>
      </div>
    </QueryClientProvider>,
  );
  return actions;
}

const CV_VALUE = {
  groupBy: { kind: "prefix", prefix: "cv" },
  groupSort: "count-desc",
  value: "藤田茜",
} as const;

describe("SelectedValueChip", () => {
  it("タグのグループは値札、追加年は角丸で出す", () => {
    renderChip(CV_VALUE);
    expect(screen.getByRole("button", { name: /^cv\/藤田茜/ }).closest(".mll-chip")).toHaveClass(
      "mll-chip--tag",
    );
    cleanup();

    renderChip({ groupBy: { kind: "addedYear" }, groupSort: "name-desc", value: "2024" });
    const chip = screen.getByRole("button", { name: /^追加日: 2024年/ }).closest(".mll-chip")!;
    expect(chip).toHaveClass("mll-chip--label");
    expect(chip).toHaveTextContent("追加日:2024年");
  });

  it("▾ で兄弟の値のドロップダウンが開き、選ぶと selectGroupValue を呼んでチップへフォーカスを戻す", async () => {
    const api = mockApi({
      "GET /api/tag-prefixes": [],
      "POST /api/library/groups": [
        buildGroupValueItem({ value: "藤田茜", count: 4 }),
        buildGroupValueItem({ value: "天音かなで", count: 3 }),
      ],
    });
    const sizeMock = mockElementSize(260, 260);
    const actions = renderChip(CV_VALUE);

    const trigger = screen.getByRole("button", { name: /^cv\/藤田茜/ });
    await userEvent.click(trigger);
    await waitFor(() => expect(api.requestsTo("POST /api/library/groups")).toHaveLength(1));
    expect(groupsQueryOf(api.requestsTo("POST /api/library/groups")[0]!)).toEqual({
      groupBy: "prefix:cv",
      groupSort: "count-desc",
    });
    await waitFor(() => expect(screen.getByLabelText("cvを検索")).toHaveFocus());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
      flushAllResizeObservers({ width: 260, height: 260 });
    });

    await userEvent.click(await screen.findByRole("button", { name: /^天音かなで ?3/ }));
    expect(actions.selectGroupValue).toHaveBeenCalledWith("天音かなで");
    expect(trigger).toHaveFocus();
    sizeMock.restore();
  });

  it("兄弟の値は、開くときの今の検索条件（チップ・検索語）をかけた値と件数を取る", async () => {
    const api = mockApi({
      "GET /api/tag-prefixes": [],
      "POST /api/library/groups": [buildGroupValueItem({ value: "天音かなで", count: 1 })],
    });
    const sizeMock = mockElementSize(260, 260);
    renderChip(CV_VALUE, queryOf({ tags: ["ASMR"], q: "雨" }));

    await userEvent.click(screen.getByRole("button", { name: /^cv\/藤田茜/ }));
    await waitFor(() => expect(api.requestsTo("POST /api/library/groups")).toHaveLength(1));
    expect(groupsQueryOf(api.requestsTo("POST /api/library/groups")[0]!)).toEqual({
      groupBy: "prefix:cv",
      groupSort: "count-desc",
      tags: ["ASMR"],
      q: "雨",
    });
    sizeMock.restore();
  });

  it("× で値一覧へ戻る", async () => {
    const actions = renderChip(CV_VALUE);

    await userEvent.click(screen.getByRole("button", { name: "値一覧へ戻る" }));

    expect(actions.backToValueList).toHaveBeenCalledWith();
  });
});

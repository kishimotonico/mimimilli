import { describe, expect, it, afterEach, beforeEach, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import FilterChipBand from "../../src/features/library/ui/FilterChipBand";
import { groupsQueryOf, mockApi, type ApiMock } from "../helpers/api";
import { EMPTY_QUERY } from "@mimimilli/shared";
import { queryOf } from "../helpers/queries";
import { createTestQueryClient } from "../helpers/render";

let api: ApiMock;

beforeEach(() => {
  api = mockApi({ "POST /api/library/groups": [] });
});

afterEach(cleanup);

function renderFilterChipBand(
  worksTotal?: number,
  overrides: Partial<React.ComponentProps<typeof FilterChipBand>> = {},
) {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <FilterChipBand
        tagPrefixes={[]}
        savedQuery={EMPTY_QUERY}
        query={{
          ...queryOf({ tags: ["cv/藤田茜", "サークル/月白製作所"], none: ["ASMR"], q: "雨" }),
          bookmarked: true,
          duration: { minMin: 20, maxMin: null },
        }}
        groupValueScope={{
          query: { ...EMPTY_QUERY, bookmarked: true },
          definition: EMPTY_QUERY,
          group: null,
        }}
        onAddTag={() => {}}
        onRemoveChip={() => {}}
        worksTotal={worksTotal}
        {...overrides}
      />
    </QueryClientProvider>,
  );
}

describe("FilterChipBand のチップ", () => {
  it("チップ本体のクリックでは兄弟値ドロップダウンを開かない（ADR-0041）", async () => {
    renderFilterChipBand();

    expect(screen.queryByRole("button", { name: "cv/藤田茜" })).toBeNull();
    await userEvent.click(screen.getByText("藤田茜"));

    expect(api.requestsTo("POST /api/library/groups")).toHaveLength(0);
  });

  it("タグは × で個別解除でき（除外のタグは NOT つき）、AND ラベルと「すべてクリア」は無い", async () => {
    const onRemoveChip = vi.fn();
    renderFilterChipBand(undefined, { onRemoveChip });

    await userEvent.click(screen.getByRole("button", { name: "cv/藤田茜を解除" }));
    expect(onRemoveChip).toHaveBeenCalledWith(
      expect.objectContaining({ field: "tags", side: "all", index: 0 }),
    );
    await userEvent.click(screen.getByRole("button", { name: "ASMRを解除" }));
    expect(onRemoveChip).toHaveBeenLastCalledWith(
      expect.objectContaining({ field: "tags", side: "none", index: 0 }),
    );
    expect(screen.getByText("NOT")).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "すべてクリア" })).toBeNull();
    expect(screen.queryByText("AND")).toBeNull();
  });

  it("タグ以外の条件（キーワード・長さ・お気に入り）も、chipText の文言のチップで出て、× で外せる", async () => {
    const onRemoveChip = vi.fn();
    renderFilterChipBand(undefined, { onRemoveChip });
    const chipOf = (label: string) =>
      screen.getByRole("button", { name: label }).closest(".mll-chip")!;

    expect(chipOf("雨を解除")).toHaveTextContent("雨");
    expect(chipOf("お気に入り: ありを解除")).toHaveTextContent("お気に入り:あり");
    expect(chipOf("長さ: 20分〜を解除")).toHaveTextContent("長さ:20分〜");

    await userEvent.click(screen.getByRole("button", { name: "お気に入り: ありを解除" }));
    expect(onRemoveChip).toHaveBeenCalledWith(expect.objectContaining({ field: "bookmarked" }));
  });

  it("保存と違うチップだけに点が付く。条件式・NOT は左にセルを持ち、含むタグは値札", () => {
    renderFilterChipBand(undefined, {
      savedQuery: { ...EMPTY_QUERY, bookmarked: true },
    });
    const dotsIn = (label: string) =>
      screen
        .getByRole("button", { name: label })
        .closest(".mll-chip")!
        .querySelectorAll(".mll-chip__dot").length;

    expect(dotsIn("お気に入り: ありを解除")).toBe(0);
    expect(dotsIn("長さ: 20分〜を解除")).toBe(1);
    expect(dotsIn("ASMRを解除")).toBe(1);
    expect(screen.getByText("NOT")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "cv/藤田茜を解除" }).closest(".mll-chip"),
    ).toHaveClass("mll-chip--tag");
  });

  it("「＋絞り込み」の候補は開いている一覧の今の検索条件を母集団にして POST /library/groups で取る", async () => {
    renderFilterChipBand();

    await userEvent.click(screen.getByRole("button", { name: /絞り込み$/ }));
    await userEvent.click(screen.getByRole("button", { name: "タグ" }));

    await waitFor(() => expect(api.requestsTo("POST /api/library/groups")).toHaveLength(1));
    const [request] = api.requestsTo("POST /api/library/groups");
    expect((request!.body as { query: { bookmarked: boolean } }).query.bookmarked).toBe(true);
    expect(request && groupsQueryOf(request)).toMatchObject({
      groupBy: "tag",
      groupSort: "count-desc",
    });
  });

  it("「＋絞り込み」のグループ分けは定義済みの prefix 全部とタグ（追加年は出ない）", async () => {
    renderFilterChipBand(undefined, {
      tagPrefixes: [
        { prefix: "cv", label: "CV", color: "cv", protected: true, displayPriority: 0 } as never,
      ],
    });

    await userEvent.click(screen.getByRole("button", { name: /絞り込み$/ }));
    const picker = screen.getByRole("group", { name: "絞り込みの種類" });
    const groupByButtons = within(picker).getAllByRole("button");
    expect(groupByButtons.map((b) => b.textContent)).toEqual(["CV", "タグ"]);
  });

  it("段を切り替えても同じポップオーバーを保ち、Esc で選んだ項目へ戻る", async () => {
    const user = userEvent.setup();
    renderFilterChipBand();
    const trigger = screen.getByRole("button", { name: "絞り込み" });
    await user.click(trigger);
    const popup = screen.getByRole("dialog");
    const picker = within(popup).getByRole("group", { name: "絞り込みの種類" });
    const [first] = within(picker).getAllByRole("button");
    await waitFor(() => expect(first).toHaveFocus());

    await user.click(within(picker).getByRole("button", { name: "タグ" }));
    expect(screen.getByRole("dialog")).toBe(popup);
    expect(within(popup).getByRole("textbox", { name: "タグを検索" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBe(popup);
    expect(within(popup).getByRole("button", { name: "タグ" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe("FilterChipBand の件数表示", () => {
  it("worksTotal が未確定のときは件数テキストを描画しない", () => {
    renderFilterChipBand();
    expect(screen.queryByText(/件$/)).toBeNull();
  });

  it("worksTotal が渡されたとき、絞り込み後件数を表示する", () => {
    renderFilterChipBand(120);
    expect(screen.getByText("120 件")).toBeInTheDocument();
  });
});

describe("値一覧ペイン表示中の件数ラベルと＋絞り込みの扱い（ADR-0041）", () => {
  it("valueList指定時は絞り込み後件数の代わりにグループ分けの名前と件数を出す", () => {
    renderFilterChipBand(undefined, {
      valueList: { label: "CV", count: 12 },
      groupValueScope: undefined,
    });
    expect(screen.getByText("CV 12 件")).toBeInTheDocument();
    expect(screen.queryByText(/^\d+ 件$/)).toBeNull();
  });

  it("valueList指定時は worksTotal が渡っても絞り込み後件数を出さない", () => {
    renderFilterChipBand(120, { valueList: { label: "CV", count: 12 } });
    expect(screen.queryByText("120 件")).toBeNull();
    expect(screen.getByText("CV 12 件")).toBeInTheDocument();
  });

  it("valueList指定時も「＋絞り込み」ボタンを出す（値一覧でもチップを足せる）", () => {
    renderFilterChipBand(undefined, { valueList: { label: "CV", count: 12 } });
    expect(screen.getByRole("button", { name: /絞り込み$/ })).toBeInTheDocument();
  });

  it("valueList未指定時は「＋絞り込み」ボタンを出す（回帰確認）", () => {
    renderFilterChipBand();
    expect(screen.getByRole("button", { name: /絞り込み$/ })).toBeInTheDocument();
  });
});

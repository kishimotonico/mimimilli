import { describe, expect, it, afterEach, beforeEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import FilterChipBand from "../../src/features/library/ui/FilterChipBand";
import type { SaveOp } from "../../src/features/library/model/saveSearch";
import { groupsQueryOf, mockApi, type ApiMock } from "../helpers/api";
import { EMPTY_QUERY, japaneseSortKey } from "@mimimilli/shared";
import { buildGroupValueItem } from "../helpers/builders";
import { queryOf } from "../helpers/queries";
import { createTestQueryClient } from "../helpers/render";

import { buildNavActions, buildReadyState } from "./fixtures/libraryNav";
import { LibraryNavigationStub } from "./fixtures/LibraryNavigationStub";

const NAV = { state: buildReadyState(), actions: buildNavActions() };

let api: ApiMock;

beforeEach(() => {
  api = mockApi({ "POST /api/library/groups": [] });
});

afterEach(cleanup);

const tagItem = (value: string, count: number) =>
  buildGroupValueItem({ value, sortKey: japaneseSortKey(value), count });

function mockCandidates() {
  api = mockApi({
    "POST /api/library/groups": {
      items: [
        tagItem("癒し", 30),
        tagItem("cv/藤田茜", 4),
        tagItem("cv/霧島レイ", 9),
        tagItem("asmr", 20),
      ],
      paths: [{ path: "cv", count: 14 }],
    },
  });
}

function renderFilterChipBand(
  worksTotal?: number,
  overrides: Partial<React.ComponentProps<typeof FilterChipBand>> = {},
) {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <LibraryNavigationStub {...NAV}>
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
          onPlaceTag={() => {}}
          onReplaceTag={() => {}}
          onRemoveChip={() => {}}
          worksTotal={worksTotal}
          {...overrides}
        />
      </LibraryNavigationStub>
    </QueryClientProvider>,
  );
}

describe("FilterChipBand のチップ", () => {
  it("タグのチップの本文を押すと、そのチップを除いた検索条件で同じ prefix のタグを取って置き換えられる", async () => {
    const onReplaceTag = vi.fn();
    api = mockApi({
      "POST /api/library/groups": {
        items: [
          tagItem("cv/藤田茜", 4),
          tagItem("cv/霧島レイ", 9),
          tagItem("cv/月城", 2),
          tagItem("癒し", 30),
        ],
        paths: [{ path: "cv", count: 14 }],
      },
    });
    renderFilterChipBand(undefined, { onReplaceTag });

    await userEvent.click(screen.getByRole("button", { name: /^cv\/藤田茜（同じ prefix/ }));

    const [request] = api.requestsTo("POST /api/library/groups");
    expect(request!.body).toMatchObject({
      groupBy: { kind: "tag" },
      query: { tags: { all: [{ kind: "tag", tag: "サークル/月白製作所" }] } },
    });
    expect(
      await screen.findByRole("button", { name: /cv\/ で始まるタグすべて/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "癒し" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /cv \/ 霧島レイ/ }));
    expect(onReplaceTag).toHaveBeenCalledWith(
      { side: "all", term: { kind: "tag", tag: "cv/藤田茜" } },
      { kind: "tag", tag: "cv/霧島レイ" },
    );
  });

  it("選んでいるグループの値を、置き換え候補の取得にも渡す", async () => {
    api = mockApi({
      "POST /api/library/groups": { items: [tagItem("cv/霧島レイ", 9)], paths: [] },
    });
    renderFilterChipBand(undefined, {
      groupValueScope: {
        query: { ...EMPTY_QUERY, bookmarked: true },
        definition: EMPTY_QUERY,
        group: { by: { kind: "prefix", prefix: "circle" }, value: "月白製作所" },
      },
    });

    await userEvent.click(screen.getByRole("button", { name: /^cv\/藤田茜（同じ prefix/ }));

    await screen.findByRole("button", { name: /cv \/ 霧島レイ/ });
    const [request] = api.requestsTo("POST /api/library/groups");
    expect(request!.body).toMatchObject({ group: { value: "月白製作所" } });
  });

  it("NOT のチップのポップオーバーも、置き換え元の側（none）を渡す", async () => {
    const onReplaceTag = vi.fn();
    api = mockApi({
      "POST /api/library/groups": {
        items: [tagItem("asmr/バイノーラル", 5), tagItem("asmr/耳かき", 3)],
        paths: [{ path: "asmr", count: 8 }],
      },
    });
    renderFilterChipBand(undefined, { onReplaceTag });

    await userEvent.click(screen.getByRole("button", { name: /^ASMR（同じ prefix/ }));
    await userEvent.click(await screen.findByRole("button", { name: /asmr \/ バイノーラル/ }));

    expect(onReplaceTag).toHaveBeenCalledWith(
      { side: "none", term: { kind: "tag", tag: "ASMR" } },
      { kind: "tag", tag: "asmr/バイノーラル" },
    );
  });

  it("同じ prefix のタグが無いときは案内を出す", async () => {
    api = mockApi({ "POST /api/library/groups": { items: [tagItem("癒し", 3)], paths: [] } });
    renderFilterChipBand();

    await userEvent.click(screen.getByRole("button", { name: /^cv\/藤田茜（同じ prefix/ }));

    expect(await screen.findByText("同じ prefix のタグはありません")).toBeInTheDocument();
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

  it("「＋タグ」の候補は開いている一覧の今の検索条件を母集団にして POST /library/groups（tag）で取る", async () => {
    renderFilterChipBand();

    await userEvent.click(screen.getByRole("button", { name: "＋タグ" }));

    await waitFor(() => expect(api.requestsTo("POST /api/library/groups")).toHaveLength(1));
    const [request] = api.requestsTo("POST /api/library/groups");
    expect((request!.body as { query: { bookmarked: boolean } }).query.bookmarked).toBe(true);
    expect(request && groupsQueryOf(request)).toMatchObject({
      groupBy: "tag",
      groupSort: "count-desc",
    });
    expect(screen.getByPlaceholderText("タグ名（-付きで NOT）")).toHaveFocus();
  });

  it("打って Enter で含むに足し、先頭の - では NOT で足す。全角の －・ー も同じ", async () => {
    const onPlaceTag = vi.fn();
    mockCandidates();
    renderFilterChipBand(undefined, { onPlaceTag });
    const open = async () => {
      await userEvent.click(screen.getByRole("button", { name: "＋タグ" }));
      return screen.getByPlaceholderText("タグ名（-付きで NOT）");
    };

    await userEvent.type(await open(), "癒し");
    await screen.findByRole("option", { name: /癒し/ });
    await userEvent.keyboard("{Enter}");
    expect(onPlaceTag).toHaveBeenLastCalledWith({ kind: "tag", tag: "癒し" }, "all");

    await userEvent.type(await open(), "-癒し");
    expect(within(await screen.findByRole("listbox")).getByText("NOT")).toBeInTheDocument();
    await waitFor(() =>
      expect(document.querySelector("[role=option][data-highlighted]")).not.toBeNull(),
    );
    await userEvent.keyboard("{Enter}");
    expect(onPlaceTag).toHaveBeenLastCalledWith({ kind: "tag", tag: "癒し" }, "none");

    await userEvent.type(await open(), "－癒し");
    await within(await screen.findByRole("listbox")).findByText("NOT");
    await waitFor(() =>
      expect(document.querySelector("[role=option][data-highlighted]")).not.toBeNull(),
    );
    await userEvent.keyboard("{Enter}");
    expect(onPlaceTag).toHaveBeenLastCalledWith({ kind: "tag", tag: "癒し" }, "none");
  });

  it("- の後ろが空なら候補を出さない。cv と打つと先頭に cv/* の行が出る", async () => {
    mockCandidates();
    renderFilterChipBand();
    await userEvent.click(screen.getByRole("button", { name: "＋タグ" }));
    const input = screen.getByPlaceholderText("タグ名（-付きで NOT）");

    await userEvent.type(input, "cv");
    const options = await screen.findAllByRole("option");
    expect(options[0]).toHaveTextContent("cv/*");
    expect(options[0]).toHaveTextContent("cv/ で始まるタグすべて");
    expect(options[0]).toHaveTextContent("14");

    await userEvent.clear(input);
    await userEvent.type(input, "-");
    await waitFor(() => expect(screen.queryAllByRole("option")).toHaveLength(0));
  });

  it("NOT に入っているタグも、打つと件数なしの行で出て、選ぶと含むへ移る", async () => {
    const onPlaceTag = vi.fn();
    api = mockApi({
      "POST /api/library/groups": { items: [tagItem("cv/藤田茜", 4)], paths: [] },
    });
    renderFilterChipBand(undefined, { onPlaceTag });
    await userEvent.click(screen.getByRole("button", { name: "＋タグ" }));

    // Ark の Combobox は、続けて打つと負荷のあるときに文字を落とす。このテストは打鍵ではなく候補と選択を見るので、1回の入力で入れる
    const field = screen.getByPlaceholderText("タグ名（-付きで NOT）");
    await userEvent.click(field);
    await userEvent.paste("asmr");
    expect(field).toHaveValue("asmr");
    const option = await screen.findByRole("option", { name: "ASMR" });
    expect(option).not.toHaveTextContent(/\d/);
    // 強調（Enter で選ばれる行）が付いてから押す
    await waitFor(() => expect(option).toHaveAttribute("data-highlighted"));
    await userEvent.keyboard("{Enter}");

    expect(onPlaceTag).toHaveBeenLastCalledWith({ kind: "tag", tag: "ASMR" }, "all");
  });

  it("含むに入っているタグは、-付きで打つと NOT の行で出て、選ぶと NOT へ移る", async () => {
    const onPlaceTag = vi.fn();
    mockCandidates();
    renderFilterChipBand(undefined, { onPlaceTag });
    await userEvent.click(screen.getByRole("button", { name: "＋タグ" }));
    await userEvent.type(screen.getByPlaceholderText("タグ名（-付きで NOT）"), "-藤田");
    await screen.findByRole("option", { name: /NOT.*藤田茜/ });
    await userEvent.keyboard("{Enter}");
    expect(onPlaceTag).toHaveBeenLastCalledWith({ kind: "tag", tag: "cv/藤田茜" }, "none");
  });

  it("Enter・Esc で閉じると「＋タグ」のボタンへフォーカスが戻り、blur で閉じたときは戻らない", async () => {
    mockCandidates();
    renderFilterChipBand();
    const open = async () => {
      await userEvent.click(screen.getByRole("button", { name: "＋タグ" }));
      return screen.getByPlaceholderText("タグ名（-付きで NOT）");
    };

    await userEvent.type(await open(), "癒し");
    await screen.findByRole("option", { name: /癒し/ });
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: "＋タグ" })).toHaveFocus());

    await open();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByRole("button", { name: "＋タグ" })).toHaveFocus());

    fireEvent.blur(await open());
    await waitFor(() => expect(screen.getByRole("button", { name: "＋タグ" })).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "＋タグ" })).not.toHaveFocus();
  });

  it("同じ側にすでに入っているタグの行は選べない", async () => {
    const onPlaceTag = vi.fn();
    mockCandidates();
    renderFilterChipBand(undefined, { onPlaceTag });
    await userEvent.click(screen.getByRole("button", { name: "＋タグ" }));

    await userEvent.type(screen.getByPlaceholderText("タグ名（-付きで NOT）"), "藤田");
    const option = await screen.findByRole("option", { name: /cv \/ 藤田茜/ });
    await userEvent.click(option);

    expect(onPlaceTag).not.toHaveBeenCalled();
  });

  it("日本語入力の変換中の Enter では確定しない", async () => {
    const onPlaceTag = vi.fn();
    mockCandidates();
    renderFilterChipBand(undefined, { onPlaceTag });
    await userEvent.click(screen.getByRole("button", { name: "＋タグ" }));
    const input = screen.getByPlaceholderText("タグ名（-付きで NOT）");
    await userEvent.type(input, "癒し");
    await screen.findByRole("option", { name: /癒し/ });

    fireEvent.keyDown(input, { key: "Enter", isComposing: true, keyCode: 229 });

    expect(onPlaceTag).not.toHaveBeenCalled();
  });
});

describe("FilterChipBand の保存の操作の畳み", () => {
  const SAVE = {
    ops: ["reset", "save"] as SaveOp[],
    folderName: "x",
    onSave: () => {},
    onOverwrite: () => {},
    onReset: () => {},
  };
  let lastRight = 0;

  beforeEach(() => {
    lastRight = 0;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        const right = this.classList.contains("mll-tagband")
          ? 400
          : this.classList.contains("mll-tagband__last")
            ? lastRight
            : 0;
        return {
          right,
          left: 0,
          top: 0,
          bottom: 0,
          width: 0,
          height: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        };
      },
    );
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.classList.contains("mll-tagband__measure") ? 114 : 0;
      },
    );
  });

  afterEach(() => vi.restoreAllMocks());

  it("最後の行に全部並べる空きが無ければ「保存 ▾」に畳み、チップが外れて空きができると、大きさが変わらなくても展開する", () => {
    lastRight = 350;
    const { rerender } = renderFilterChipBand(1, { save: SAVE });
    const bar = (total: number, query = EMPTY_QUERY) => (
      <QueryClientProvider client={createTestQueryClient()}>
        <LibraryNavigationStub {...NAV}>
          <FilterChipBand
            tagPrefixes={[]}
            savedQuery={EMPTY_QUERY}
            query={query}
            groupValueScope={{ query, definition: EMPTY_QUERY, group: null }}
            onPlaceTag={() => {}}
            onReplaceTag={() => {}}
            onRemoveChip={() => {}}
            worksTotal={total}
            save={SAVE}
          />
        </LibraryNavigationStub>
      </QueryClientProvider>
    );

    expect(screen.getByRole("button", { name: "保存" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "検索を保存" })).toBeNull();
    // 同じ寸法のまま描き直しても往復しない
    rerender(bar(2));
    rerender(bar(3));
    expect(screen.getByRole("button", { name: "保存" })).toBeInTheDocument();

    lastRight = 100;
    rerender(bar(4));
    expect(screen.getByRole("button", { name: "検索を保存" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "保存" })).toBeNull();
  });
});

describe("FilterChipBand の保存の操作", () => {
  const OPS: SaveOp[] = ["reset", "overwrite", "saveAs"];

  it("ops の順に並べ、「戻す」で onReset を呼ぶ", async () => {
    const onReset = vi.fn();
    renderFilterChipBand(1, {
      save: { ops: OPS, folderName: "自作", onSave: vi.fn(), onOverwrite: vi.fn(), onReset },
    });

    const names = screen
      .getAllByRole("button")
      .map((button) => button.textContent)
      .filter((text) => ["戻す", "「自作」を上書き", "別名で保存"].includes(text ?? ""));
    expect(names).toEqual(["戻す", "「自作」を上書き", "別名で保存"]);
    await userEvent.click(screen.getByRole("button", { name: "戻す" }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("畳んだ「保存 ▾」のメニューにも、同じ順で「戻す」まで入る", async () => {
    const onReset = vi.fn();
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        const right = this.classList.contains("mll-tagband")
          ? 400
          : this.classList.contains("mll-tagband__last")
            ? 390
            : 0;
        return {
          right,
          left: 0,
          top: 0,
          bottom: 0,
          width: 0,
          height: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        };
      },
    );
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.classList.contains("mll-tagband__measure") ? 114 : 0;
      },
    );
    renderFilterChipBand(1, {
      save: { ops: OPS, folderName: "自作", onSave: vi.fn(), onOverwrite: vi.fn(), onReset },
    });

    await userEvent.click(screen.getByRole("button", { name: "保存" }));
    const dialog = await screen.findByRole("dialog", { name: "保存" });
    expect(
      within(dialog)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(
      OPS.map(
        (op) =>
          ({
            reset: "戻す",
            overwrite: "「自作」を上書き",
            saveAs: "別名で保存",
            save: "検索を保存",
          })[op],
      ),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "戻す" }));
    expect(onReset).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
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

describe("値一覧ペイン表示中の件数ラベルと＋タグの扱い（ADR-0041）", () => {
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

  it("valueList指定時も「＋タグ」ボタンを出す（値一覧でもチップを足せる）", () => {
    renderFilterChipBand(undefined, { valueList: { label: "CV", count: 12 } });
    expect(screen.getByRole("button", { name: "＋タグ" })).toBeInTheDocument();
  });

  it("valueList未指定時は「＋タグ」ボタンを出す（回帰確認）", () => {
    renderFilterChipBand();
    expect(screen.getByRole("button", { name: "＋タグ" })).toBeInTheDocument();
  });
});

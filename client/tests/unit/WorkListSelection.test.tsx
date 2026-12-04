import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import userEvent from "@testing-library/user-event";
import WorkListPane from "../../src/features/library/ui/WorkListPane";
import FilterChipBand from "../../src/features/library/ui/FilterChipBand";
import { buildNav } from "./fixtures/libraryNav";
import { buildWorkListItem } from "../helpers/builders";
import { clearResizeObservers, flushAllResizeObservers, mockElementSize } from "./setup";

vi.mock("../../src/entities/player/model/usePlayWork", () => ({
  usePlayWork: () => ({ playWork: vi.fn(), resumeWork: vi.fn() }),
}));

const works = Array.from({ length: 10 }, (_, i) =>
  buildWorkListItem({ id: `w${i}`, title: `作品 ${i}`, totalDurationSec: 0, trackCount: 0 }),
);

let sizeMock: { restore: () => void };

beforeEach(() => {
  sizeMock = mockElementSize(300, 600) as unknown as { restore: () => void };
});

afterEach(() => {
  cleanup();
  sizeMock.restore();
  clearResizeObservers();
});

// `?work=` の代わりに state で単一選択を持つ nav
function Harness({ selectWork }: { selectWork: (id: string | null) => void }) {
  const [selectedWorkId, setSelectedWorkId] = useState<string | null>(null);
  const nav = buildNav({
    selectedWorkId,
    selectWork: (id) => {
      selectWork(id);
      setSelectedWorkId(id);
    },
  });
  return (
    <WorkListPane
      nav={nav}
      works={works}
      worksQueryKey="k"
      pagination={{ hasNextPage: false }}
      emptyState={{ searchQuery: "", onClearSearch: vi.fn() }}
    />
  );
}

async function renderList() {
  const selectWork = vi.fn();
  const view = render(
    <JotaiProvider store={createStore()}>
      <Harness selectWork={selectWork} />
    </JotaiProvider>,
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
    flushAllResizeObservers({ width: 300, height: 600 });
  });
  return { nav: { selectWork }, ...view };
}

const row = (i: number) => screen.getByRole("button", { name: new RegExp(`作品 ${i}を選択`) });
const selectedTitles = () =>
  screen
    .getAllByRole("button", { pressed: true })
    .map((el) => el.getAttribute("data-work-id"))
    .sort();

describe("作品リストの複数選択", () => {
  it("Ctrl+クリックで追加・解除し、2件以上のときだけカーソルを示す", async () => {
    const { nav } = await renderList();
    const user = userEvent.setup();

    await user.click(row(1));
    expect(nav.selectWork).toHaveBeenLastCalledWith("w1");

    await user.keyboard("{Control>}");
    await user.click(row(3));
    await user.keyboard("{/Control}");
    expect(nav.selectWork).toHaveBeenLastCalledWith(null);
    expect(selectedTitles()).toEqual(["w1", "w3"]);
    expect(row(3)).toHaveClass("is-on", "is-focused");
    expect(row(1)).not.toHaveClass("is-focused");

    await user.keyboard("{Control>}");
    await user.click(row(3));
    await user.keyboard("{/Control}");
    expect(nav.selectWork).toHaveBeenLastCalledWith("w1");
    expect(selectedTitles()).toEqual(["w1"]);
    expect(row(1)).not.toHaveClass("is-focused");
  });

  it("Shift+クリックでアンカーから範囲を選び、Shift+矢印で先端が動く", async () => {
    await renderList();
    const user = userEvent.setup();

    await user.click(row(1));
    await user.keyboard("{Shift>}");
    await user.click(row(3));
    await user.keyboard("{/Shift}");
    expect(selectedTitles()).toEqual(["w1", "w2", "w3"]);
    expect(row(3)).toHaveClass("is-focused");
    expect(row(1)).not.toHaveClass("is-focused");

    row(3).focus();
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(selectedTitles()).toEqual(["w1", "w2", "w3", "w4"]);
    await user.keyboard("{Shift>}{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}{/Shift}");
    expect(selectedTitles()).toEqual(["w0", "w1"]);
  });

  it("Esc と背景のクリックで解除する", async () => {
    const { nav, container } = await renderList();
    const user = userEvent.setup();

    await user.click(row(1));
    await user.keyboard("{Shift>}");
    await user.click(row(2));
    await user.keyboard("{/Shift}");
    await user.keyboard("{Escape}");
    expect(nav.selectWork).toHaveBeenLastCalledWith(null);
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);

    await user.click(row(1));
    await user.keyboard("{Shift>}");
    await user.click(row(2));
    await user.keyboard("{/Shift}");
    await user.click(container.querySelector("[data-work-list]")!);
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
  });
});

describe("FilterChipBand の選択件数", () => {
  function renderBand(count: number, onClear = vi.fn()) {
    render(
      <FilterChipBand
        tagPrefixes={[]}
        selectedTags={[]}
        onAddTag={() => {}}
        onRemoveTag={() => {}}
        worksTotal={248}
        selection={{ count, onClear }}
      />,
    );
    return onClear;
  }

  it("2件以上で「12 / 248 件を選択」と解除の × を出す", async () => {
    const onClear = renderBand(12);
    expect(screen.getByText("12 / 248 件を選択")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "選択を解除" }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("1件以下では総数のままで × も出さない", () => {
    renderBand(1);
    expect(screen.getByText("248 件")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "選択を解除" })).toBeNull();
  });
});

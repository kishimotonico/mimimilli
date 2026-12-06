import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AnimatePresence } from "motion/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import WorkBulkTagDialog from "../../src/widgets/work-list/ui/WorkBulkTagDialog";

const mocks = vi.hoisted(() => ({
  counts: vi.fn(),
  allTags: vi.fn(),
}));

vi.mock("../../src/entities/work/api", () => ({ getBulkWorkTagCounts: mocks.counts }));
vi.mock("../../src/entities/tag/api", () => ({ getAllTags: mocks.allTags }));

function setup(onSelect = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AnimatePresence>
        <WorkBulkTagDialog workIds={["a", "b"]} onSelect={onSelect} onClose={vi.fn()} />
      </AnimatePresence>
    </QueryClientProvider>,
  );
  return onSelect;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.allTags.mockResolvedValue(["耳かき"]);
});

describe("WorkBulkTagDialog", () => {
  it("件数が確定するまでは既存のタグを選べず、新しいタグは作れる", async () => {
    mocks.counts.mockReturnValue(new Promise(() => {}));
    const onSelect = setup();
    const user = userEvent.setup();

    await user.type(screen.getByRole("combobox"), "耳かき");
    expect(await screen.findByRole("option", { name: /耳かき/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.type(screen.getByRole("combobox"), "x");
    await user.click(await screen.findByRole("option", { name: /新規作成/ }));
    expect(onSelect).toHaveBeenCalledWith("耳かきx");
  });

  it("件数の取得に失敗したら、既存のタグは選べないままエラーを出す", async () => {
    mocks.counts.mockRejectedValue(new Error("boom"));
    setup();
    const user = userEvent.setup();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "付与済みのタグの取得に失敗しました",
    );
    await user.type(screen.getByRole("combobox"), "耳かき");
    expect(await screen.findByRole("option", { name: /耳かき/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("全件に付いているタグは選べず、一部のタグは選べる", async () => {
    mocks.allTags.mockResolvedValue(["耳かき", "囁き"]);
    mocks.counts.mockResolvedValue({ 耳かき: 2, 囁き: 1 });
    setup();
    const user = userEvent.setup();

    await user.type(screen.getByRole("combobox"), "き");
    expect(await screen.findByRole("option", { name: /耳かき/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("option", { name: /囁き/ })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});

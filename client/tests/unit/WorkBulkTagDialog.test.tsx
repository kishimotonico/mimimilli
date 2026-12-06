import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { AnimatePresence } from "motion/react";
import { describe, expect, it, vi } from "vitest";
import { apiError, mockApi, type ApiRoutes } from "../helpers/api";
import WorkBulkTagDialog from "../../src/widgets/work-list/ui/WorkBulkTagDialog";
import { createTestQueryClient } from "../helpers/render";

function setup(routes: ApiRoutes, onSelect = vi.fn()) {
  mockApi({ "GET /api/tags": ["耳かき"], ...routes });
  const client = createTestQueryClient();
  render(
    <QueryClientProvider client={client}>
      <AnimatePresence>
        <WorkBulkTagDialog workIds={["a", "b"]} onSelect={onSelect} onClose={vi.fn()} />
      </AnimatePresence>
    </QueryClientProvider>,
  );
  return onSelect;
}

describe("WorkBulkTagDialog", () => {
  it("件数が確定するまでは既存のタグを選べず、新しいタグは作れる", async () => {
    const onSelect = setup({
      "POST /api/works/bulk/tag-counts": () => new Promise<never>(() => {}),
    });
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
    setup({ "POST /api/works/bulk/tag-counts": apiError(500, "internal") });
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
    setup({
      "GET /api/tags": ["耳かき", "囁き"],
      "POST /api/works/bulk/tag-counts": { counts: { 耳かき: 2, 囁き: 1 } },
    });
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

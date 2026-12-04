import type { ReactElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkTags } from "../../src/features/library/ui/preview/WorkTags";
import type { WorkTagsEditing } from "../../src/features/library/ui/preview/useWorkPageEditor";
import { mockApi } from "../helpers/api";
import { buildSettings, buildWork } from "../helpers/builders";
import { nts } from "../helpers/tag";

function renderTags(ui: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  mockApi({ "GET /api/settings": buildSettings(), "GET /api/tag-prefixes": [] });
});
afterEach(() => cleanup());

const manyTags = nts(Array.from({ length: 12 }, (_, i) => `タグ${String(i + 1).padStart(2, "0")}`));

describe("WorkTags", () => {
  it("先頭8個と「+N」を出し、「+N」を押すと全部出る", () => {
    renderTags(<WorkTags work={buildWork({ tags: manyTags })} onTagClick={vi.fn()} />);

    expect(screen.getAllByRole("button", { name: /で絞り込む$/ })).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: "残り4個のタグを表示" }));
    expect(screen.getAllByRole("button", { name: /で絞り込む$/ })).toHaveLength(12);
    expect(screen.queryByRole("button", { name: /個のタグを表示$/ })).toBeNull();
  });

  it("折り畳み中にタグを足せたら、全部のタグを開く", async () => {
    const addTag = vi.fn().mockResolvedValue({ status: "saved" });
    const editing: WorkTagsEditing = {
      canEdit: true,
      isSaving: false,
      suggestions: ["新しいタグ"],
      confirmingRemoveTag: null,
      addTag,
      requestRemoveTag: vi.fn(),
      confirmRemoveTag: vi.fn(),
      cancelRemoveTag: vi.fn(),
    };
    renderTags(
      <WorkTags work={buildWork({ tags: manyTags })} onTagClick={vi.fn()} editing={editing} />,
    );

    await userEvent.click(screen.getByRole("button", { name: "タグを追加" }));
    await userEvent.type(screen.getByRole("combobox"), "新");
    await userEvent.click(screen.getByRole("option", { name: /新しいタグ/ }));

    await waitFor(() => expect(addTag).toHaveBeenCalledWith("新しいタグ"));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /個のタグを表示$/ })).toBeNull(),
    );
    expect(screen.getAllByRole("button", { name: /で絞り込む$/ })).toHaveLength(12);
  });

  it("8個以下なら「+N」を出さない", () => {
    renderTags(<WorkTags work={buildWork({ tags: manyTags.slice(0, 8) })} onTagClick={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /個のタグを表示$/ })).toBeNull();
  });

  it("タグの押下で絞り込みを呼び、追加・削除の操作は持たない", () => {
    const onTagClick = vi.fn();
    renderTags(<WorkTags work={buildWork({ tags: nts(["ASMR"]) })} onTagClick={onTagClick} />);

    fireEvent.click(screen.getByRole("button", { name: "タグ「ASMR」で絞り込む" }));
    expect(onTagClick).toHaveBeenCalledWith("ASMR", { ctrlKey: false, metaKey: false });
    expect(screen.queryByRole("button", { name: /追加|外す|編集/ })).toBeNull();
  });
});

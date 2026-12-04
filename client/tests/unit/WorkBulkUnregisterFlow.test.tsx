import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider, createStore } from "jotai";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import WorkBulkUnregisterFlow from "../../src/features/library/ui/WorkBulkUnregisterFlow";
import { useUnregisterAftermath } from "../../src/features/library/ui/useUnregisterAftermath";
import { buildWorkListItem } from "../helpers/builders";
import { buildNav } from "./fixtures/libraryNav";

const mocks = vi.hoisted(() => ({
  unregister: vi.fn(),
  selectAll: vi.fn(),
  focusListAfterRemoval: vi.fn(),
}));

vi.mock("../../src/features/library/ui/LibraryBulkActionsProvider", () => ({
  useLibraryBulkActions: () => ({ unregister: mocks.unregister }),
}));
vi.mock("../../src/features/library/model/useWorkSelection", () => ({
  useWorkSelection: () => ({ selectAll: mocks.selectAll }),
}));
vi.mock("../../src/features/library/ui/focusListEntry", () => ({
  focusListAfterRemoval: mocks.focusListAfterRemoval,
}));
vi.mock("../../src/entities/library/model/navigationActions", async () => {
  const { atom } = await import("jotai");
  return { deselectUnregisteredWorkAtom: atom(null, () => {}) };
});

const nav = buildNav();
const works = ["a", "b", "c", "d"].map((id) => buildWorkListItem({ id, title: id }));

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <JotaiProvider store={createStore()}>{children}</JotaiProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => vi.clearAllMocks());

describe("WorkBulkUnregisterFlow", () => {
  it("一部が失敗したら、失敗した作品の先頭（選択の並び順）へフォーカスとカーソルをそろえ、その作品だけを選択に残す", async () => {
    mocks.unregister.mockResolvedValueOnce({ failedIds: ["c", "a"] });
    const onDone = vi.fn();
    render(
      <WorkBulkUnregisterFlow ids={["a", "b", "c"]} nav={nav} works={works} onDone={onDone} />,
      { wrapper },
    );
    await userEvent.click(screen.getByRole("button", { name: "登録解除" }));

    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(mocks.selectAll).toHaveBeenCalledWith(["a", "c"], "a");
    expect(mocks.focusListAfterRemoval).toHaveBeenCalledWith("a", false);
  });

  it("失敗が無ければ選択を触らず、フォーカスは隣の作品に任せる", async () => {
    mocks.unregister.mockResolvedValueOnce({ failedIds: [] });
    const onDone = vi.fn();
    render(<WorkBulkUnregisterFlow ids={["a"]} nav={nav} works={works} onDone={onDone} />, {
      wrapper,
    });
    await userEvent.click(screen.getByRole("button", { name: "登録解除" }));

    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(mocks.selectAll).not.toHaveBeenCalled();
    expect(mocks.focusListAfterRemoval).toHaveBeenCalledWith(null, false);
  });
});

describe("useUnregisterAftermath", () => {
  it("失敗した作品があればその先頭を、無ければ隣の作品をフォーカスの移し先にする", () => {
    const { result } = renderHook(() => useUnregisterAftermath(null, ""), { wrapper });
    act(() => result.current(["a", "b"])(["a"], ["b"]));
    expect(mocks.focusListAfterRemoval).toHaveBeenLastCalledWith("b", false);
    act(() => result.current(["a", "b"])(["a", "b"]));
    expect(mocks.focusListAfterRemoval).toHaveBeenLastCalledWith(null, false);
  });
});

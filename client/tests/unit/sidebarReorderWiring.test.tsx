// 並べ替えの保存中（PUT /smart-folders/order が未完了）は、サイドバーの行がドラッグ元にならない。
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import LibrarySidebarPanel from "../../src/features/library/ui/LibrarySidebarPanel";
import { SMART_FOLDER_DRAG_TYPE } from "../../src/features/library/model/sidebarRows";
import SidebarScroll from "../../src/shared/ui/sidebar/SidebarScroll";
import { mockApi } from "../helpers/api";
import { defaultSmartFolders } from "../helpers/smartFolders";
import { createTestQueryClient } from "../helpers/render";

type MonitorConfig = {
  onDrop: (args: {
    source: { data: Record<string, unknown> };
    location: { current: { dropTargets: Array<{ data: Record<string, unknown> }> } };
  }) => void;
};

const monitor = vi.hoisted(() => ({ config: null as MonitorConfig | null }));

vi.mock("@atlaskit/pragmatic-drag-and-drop/element/adapter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@atlaskit/pragmatic-drag-and-drop/element/adapter")>()),
  monitorForElements: (config: MonitorConfig) => {
    monitor.config = config;
    return () => {
      monitor.config = null;
    };
  },
}));
vi.mock("@atlaskit/pragmatic-drag-and-drop-hitbox/list-item", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@atlaskit/pragmatic-drag-and-drop-hitbox/list-item")>()),
  extractInstruction: () => ({ operation: "reorder-after" }),
}));

afterEach(() => {
  cleanup();
  monitor.config = null;
  vi.unstubAllGlobals();
});

describe("サイドバーの並べ替えの保存中のロック", () => {
  it("保存が終わるまで行は draggable でなく、終わると戻る", async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => {
      finish = resolve;
    });
    mockApi({
      "PUT /api/smart-folders/order": async () => {
        await gate;
        return defaultSmartFolders();
      },
      "GET /api/smart-folders/counts": {},
    });
    const folders = defaultSmartFolders();
    const queryClient = createTestQueryClient();
    const view = render(
      <QueryClientProvider client={queryClient}>
        <div className="mle-app">
          <SidebarScroll>
            <LibrarySidebarPanel
              folders={{ status: "ready", folders }}
              activeFolderId="all"
              activeGroup={null}
              tagPrefixes={[]}
              filtered={false}
              onSaveSearch={vi.fn()}
              onOpenFolder={vi.fn()}
              onOpenGroupValue={vi.fn()}
              onAddTag={vi.fn()}
              onDropWorks={vi.fn()}
            />
          </SidebarScroll>
        </div>
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "編集" }));
    const rows = () => [...view.container.querySelectorAll<HTMLElement>("[data-edit-row]")];
    await waitFor(() => expect(rows()[0]!.getAttribute("draggable")).toBe("true"));

    act(() =>
      monitor.config!.onDrop({
        source: { data: { type: SMART_FOLDER_DRAG_TYPE, id: folders[0]!.id } },
        location: { current: { dropTargets: [{ data: { id: folders[1]!.id } }] } },
      }),
    );
    await waitFor(() => expect(rows()[0]!.getAttribute("draggable")).not.toBe("true"));

    await act(async () => finish());
    await waitFor(() => expect(rows()[0]!.getAttribute("draggable")).toBe("true"));
  });
});

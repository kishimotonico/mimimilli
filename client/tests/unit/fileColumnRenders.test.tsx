// Files のカラムで矢印キーを1回押したときの描き直しの範囲（TASK-559）。
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { workspacePath, type WorkspacePath } from "@mimimilli/shared";
import FileColumn from "../../src/features/files/ui/FileColumn";
import type { FsEntry } from "../../src/features/files/model/types";

const spies = vi.hoisted(() => ({ sorts: vi.fn(), rowRenders: vi.fn() }));

vi.mock("../../src/features/files/model/types", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/features/files/model/types")>();
  return {
    ...actual,
    sortEntries: (...args: Parameters<typeof actual.sortEntries>) => {
      spies.sorts();
      return actual.sortEntries(...args);
    },
  };
});

vi.mock("../../src/features/files/model/workFolderDisplay", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/features/files/model/workFolderDisplay")>();
  return {
    ...actual,
    getWorkFolderDisplay: (...args: Parameters<typeof actual.getWorkFolderDisplay>) => {
      spies.rowRenders(args[0]);
      return actual.getWorkFolderDisplay(...args);
    },
  };
});

afterEach(cleanup);

const ENTRY_COUNT = 500;

const entries: FsEntry[] = Array.from({ length: ENTRY_COUNT }, (_, i) => ({
  path: workspacePath(`lib/file-${String(i).padStart(4, "0")}.txt`),
  name: `file-${String(i).padStart(4, "0")}.txt`,
  isDir: false,
  size: 10,
  childCount: 0,
  workId: null,
  workRelPath: null,
})) as unknown as FsEntry[];

const identityConflictPaths = new Map();
const matchPlaying = () => false;
const noop = () => {};

function Harness() {
  const [selectedPath, setSelectedPath] = useState<WorkspacePath | null>(entries[0]!.path);
  return (
    <FileColumn
      title="lib"
      entries={entries}
      identityConflictPaths={identityConflictPaths}
      selectedPath={selectedPath}
      matchPlaying={matchPlaying}
      isPlaybackActive={false}
      onOpenDir={noop}
      onSelectFile={noop}
      onFocusEntry={setSelectedPath}
      onPlayFile={noop}
    />
  );
}

describe("FileColumn の矢印キー", () => {
  it("1回押しても並べ替えは走らず、描き直される行は選択の前後の行だけ", async () => {
    render(<Harness />);
    const rows = screen.getAllByRole("button");
    expect(rows).toHaveLength(ENTRY_COUNT);
    spies.sorts.mockClear();
    spies.rowRenders.mockClear();

    await act(async () => {
      fireEvent.keyDown(rows[0]!, { key: "ArrowDown" });
    });

    const names = new Set(spies.rowRenders.mock.calls.map(([name]) => name as string));
    expect(spies.sorts).not.toHaveBeenCalled();
    expect([...names].sort()).toEqual(["file-0000.txt", "file-0001.txt"]);
    expect(spies.rowRenders).toHaveBeenCalledTimes(2);
  });
});

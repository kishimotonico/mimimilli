import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { FsEntry } from "@mimimilli/shared";
import { buildFsEntry } from "../helpers/builders";
import FileRow from "../../src/features/files/ui/FileRow";

afterEach(cleanup);

function makeEntry(overrides: Parameters<typeof buildFsEntry>[0]): FsEntry {
  return buildFsEntry({
    size: 1000,
    fileType: "mp3",
    ...overrides,
  });
}

function renderRow(entry: FsEntry, overrides: Partial<React.ComponentProps<typeof FileRow>> = {}) {
  return render(
    <FileRow
      entry={entry}
      identityConflict={null}
      flatIndex={0}
      tabIndex={0}
      isFocused={false}
      isPlaying={false}
      onClick={vi.fn()}
      onActivate={vi.fn()}
      onArrowKey={vi.fn()}
      {...overrides}
    />,
  );
}

describe("FileRow", () => {
  it("単一ファイルが自分自身の作品として登録済みなら作品バッジを出す", () => {
    renderRow(makeEntry({ path: "track01.mp3", workId: "RJ501001", workRelPath: "" }));
    expect(screen.getByText("RJ501001")).toBeInTheDocument();
  });

  it("フォルダー内の1ファイルだけが登録された作品扱いのときはバッジを出さない", () => {
    renderRow(makeEntry({ path: "track01.mp3", workId: "RJ501001", workRelPath: "track02.mp3" }));
    expect(screen.queryByText("RJ501001")).toBeNull();
  });

  it("未登録ファイルはバッジを出さない", () => {
    renderRow(makeEntry({ path: "track01.mp3" }));
    expect(screen.queryByText("作品")).toBeNull();
  });
});

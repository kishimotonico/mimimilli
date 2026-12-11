import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../helpers/render";
import type { ResolvedTrack } from "@mimimilli/shared";
import userEvent from "@testing-library/user-event";
import { WorkTrackList } from "../../src/widgets/work-detail/ui/WorkTrackList";

afterEach(() => cleanup());

function makeTracks(count: number): ResolvedTrack[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `t${i}`,
    title: `トラック${i}`,
    file: `t${i}.mp3`,
    durationSec: 120,
    durationKind: "resolved",
  }));
}

const trackRows = () => screen.getAllByRole("button", { name: /を再生$/ });

function renderList(overrides: Partial<React.ComponentProps<typeof WorkTrackList>> = {}) {
  const onPlay = vi.fn();
  const onEnqueue = vi.fn();
  renderWithProviders(
    <WorkTrackList
      work={{ id: "w1", title: "作品", cover: null }}
      tracks={makeTracks(3)}
      isPlayable
      playingTrackId={null}
      hasResume={false}
      resumeTrackId={null}
      resumeOffsetSec={0}
      onPlay={onPlay}
      onEnqueue={onEnqueue}
      heading={<h3>トラック</h3>}
      {...overrides}
    />,
  );
  return { onPlay, onEnqueue };
}

describe("WorkTrackList のキーボード操作", () => {
  it("roving tabindexで最初はトラック0だけがTabストップになる", () => {
    renderList();
    const rows = trackRows();
    expect(rows[0]).toHaveAttribute("tabindex", "0");
    expect(rows[1]).toHaveAttribute("tabindex", "-1");
    expect(rows[2]).toHaveAttribute("tabindex", "-1");
  });

  it("再生中のトラックがあれば、初期のroving位置はそこになる", () => {
    renderList({ playingTrackId: "t2" });
    const rows = trackRows();
    expect(rows[2]).toHaveAttribute("tabindex", "0");
  });

  it("ArrowDown/ArrowUpで次/前の行へフォーカスが移り、rovingも追従する", () => {
    renderList();
    const rows = trackRows();
    rows[0]?.focus();
    fireEvent.keyDown(rows[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[1]);
    expect(rows[1]).toHaveAttribute("tabindex", "0");
    expect(rows[0]).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(rows[1]!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(rows[0]);
  });

  it("End/Homeで末尾・先頭へ移動する", () => {
    renderList();
    const rows = trackRows();
    rows[0]?.focus();
    fireEvent.keyDown(rows[0]!, { key: "End" });
    expect(document.activeElement).toBe(rows[2]);

    fireEvent.keyDown(rows[2]!, { key: "Home" });
    expect(document.activeElement).toBe(rows[0]);
  });

  it("Enter相当のクリックでそのトラックを再生する", () => {
    const { onPlay } = renderList();
    const rows = trackRows();
    fireEvent.click(rows[1]!);
    expect(onPlay).toHaveBeenCalledWith("t1");
  });

  it("行の … から、そのトラックを次に再生・末尾に追加できる", async () => {
    const user = userEvent.setup();
    const { onEnqueue } = renderList();
    const more = screen.getAllByRole("button", { name: "その他の操作" });
    await user.click(more[1]!);
    await user.click(screen.getByRole("menuitem", { name: "次に再生" }));
    expect(onEnqueue).toHaveBeenLastCalledWith("t1", "next");

    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await user.click(more[2]!);
    await user.click(screen.getByRole("menuitem", { name: "末尾に追加" }));
    expect(onEnqueue).toHaveBeenLastCalledWith("t2", "end");
  });

  it("行の右クリックで同じメニューを出し、ブラウザのメニューは止める", async () => {
    const user = userEvent.setup();
    const { onEnqueue } = renderList();
    const row = trackRows()[2]!;
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    row.dispatchEvent(event);
    await user.click(await screen.findByRole("menuitem", { name: "末尾に追加" }));
    expect(onEnqueue).toHaveBeenCalledExactlyOnceWith("t2", "end");
    expect(event.defaultPrevented).toBe(true);
  });

  it("トラックが0件でも見出しと「トラックなし」を出す", () => {
    renderList({ tracks: [] });
    expect(screen.getByRole("heading", { name: "トラック" })).toBeInTheDocument();
    expect(screen.getByText("トラックなし")).toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("再生不可のときは全行disabledでロービングも無効になる", () => {
    renderList({ isPlayable: false });
    const rows = trackRows();
    rows.forEach((row) => expect(row).toBeDisabled());
    expect(screen.queryByRole("button", { name: "その他の操作" })).toBeNull();
  });
});

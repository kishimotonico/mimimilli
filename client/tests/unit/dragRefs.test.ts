import { describe, expect, it } from "vitest";
import { dragItemRefs, refDragOf } from "../../src/entities/playlist/model/dragRefs";
import { playlistItemDragData } from "../../src/entities/playlist/model/itemDrag";
import { trackDragData } from "../../src/entities/work/model/trackDrag";
import { workDragData } from "../../src/entities/work/model/workDrag";

describe("refDragOf", () => {
  it("作品・トラック行・プレイリストの項目のドラッグだけを読む", () => {
    expect(refDragOf(workDragData(["a", "b"]))).toEqual({ kind: "works", ids: ["a", "b"] });
    expect(refDragOf(trackDragData({ workId: "w", trackId: "t" }))).toEqual({
      kind: "track",
      workId: "w",
      trackId: "t",
    });
    expect(
      refDragOf(playlistItemDragData({ playlistId: "p", itemIds: ["i"], refs: [], grabbedId: "i" }))
        ?.kind,
    ).toBe("playlist-items");
    expect(refDragOf({ type: "play-queue-item", key: "k" })).toBeNull();
  });
});

describe("dragItemRefs", () => {
  it("作品は表示順のまま作品まるごとの参照にし、トラックは1つの参照にする", () => {
    expect(dragItemRefs({ kind: "works", ids: ["b", "a"] }, null)).toEqual([
      { kind: "work", workId: "b" },
      { kind: "work", workId: "a" },
    ]);
    expect(dragItemRefs({ kind: "track", workId: "w", trackId: "t" }, null)).toEqual([
      { kind: "track", workId: "w", trackId: "t" },
    ]);
  });

  it("プレイリストの項目は、再生できる項目の参照だけを並びのまま残す", () => {
    const drag = {
      kind: "playlist-items" as const,
      drag: {
        playlistId: "p",
        itemIds: ["i1", "i2", "i3"],
        refs: [
          { kind: "work" as const, workId: "w1" },
          { kind: "track" as const, workId: "w2", trackId: "t" },
          { kind: "work" as const, workId: "w3" },
        ],
        grabbedId: "i1",
      },
    };
    expect(dragItemRefs(drag, new Set(["i1", "i3"]))).toEqual([
      { kind: "work", workId: "w1" },
      { kind: "work", workId: "w3" },
    ]);
    expect(dragItemRefs(drag, null)).toHaveLength(3);
  });
});

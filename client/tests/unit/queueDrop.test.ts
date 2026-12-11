import { describe, expect, it } from "vitest";
import { queueDragOf } from "../../src/features/player/model/queueDrop";
import { trackDragData } from "../../src/entities/work/model/trackDrag";
import { workDragData } from "../../src/entities/work/model/workDrag";

describe("queueDragOf", () => {
  it("作品とトラック行のドラッグだけをキューへ足せるものとして読む", () => {
    expect(queueDragOf(workDragData(["a", "b"]))).toEqual({ kind: "works", ids: ["a", "b"] });
    expect(queueDragOf(trackDragData({ workId: "w", trackId: "t" }))).toEqual({
      kind: "track",
      workId: "w",
      trackId: "t",
    });
    expect(queueDragOf({ type: "play-queue-item", key: "k" })).toBeNull();
  });
});

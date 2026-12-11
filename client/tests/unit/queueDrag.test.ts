import { describe, expect, it } from "vitest";
import { queueDragOf } from "../../src/features/player/model/queueDrop";
import { trackDragData } from "../../src/widgets/work-detail/model/trackDrag";
import { inListOrder, workDragData } from "../../src/widgets/work-list/model/workDrag";

describe("inListOrder", () => {
  it("選択の順ではなく一覧の表示順に並べ、一覧に無い作品は後ろへ回す", () => {
    const list = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(inListOrder(["c", "x", "a"], list)).toEqual(["a", "c", "x"]);
  });
});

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

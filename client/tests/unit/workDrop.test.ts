import { describe, expect, it } from "vitest";
import {
  draggedWorkIds,
  workDragData,
  workDragIds,
} from "../../src/features/library/model/workDrag";

describe("作品のドラッグで運ぶもの", () => {
  it("選択の中を掴めば選択全体、外なら掴んだ1件", () => {
    const selected = new Set(["a", "b"]);
    expect(draggedWorkIds(selected, "b")).toEqual(["a", "b"]);
    expect(draggedWorkIds(selected, "c")).toEqual(["c"]);
  });

  it("作品のドラッグのデータだけから ID を読む", () => {
    expect(workDragIds(workDragData(["a"]))).toEqual(["a"]);
    expect(workDragIds({ type: "smart-folder", id: "fav" })).toBeNull();
  });
});

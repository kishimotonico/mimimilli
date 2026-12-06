import { describe, expect, it } from "vitest";
import { workDragData, workDragIds } from "../../src/widgets/work-list/model/workDrag";

describe("作品のドラッグで運ぶもの", () => {
  it("作品のドラッグのデータだけから ID を読む", () => {
    expect(workDragIds(workDragData(["a"]))).toEqual(["a"]);
    expect(workDragIds({ type: "smart-folder", id: "fav" })).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  draggedWorkIds,
  workDragData,
  workDragIds,
} from "../../src/features/library/model/workDrag";
import { workBulkAssignMessages } from "../../src/features/library/model/workBulkAssign";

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

describe("一括付与のトースト", () => {
  const tag = { kind: "tag", tag: "耳かき" } as const;
  const bookmark = { kind: "bookmark" } as const;

  it("件数は値が変わった作品の数で、1件なら件数を出さない", () => {
    expect(workBulkAssignMessages(bookmark, { changed: 1, failed: 0, total: 3 })).toEqual({
      done: "お気に入りに追加しました",
      already: null,
      failed: null,
    });
    expect(workBulkAssignMessages(tag, { changed: 12, failed: 0, total: 12 }).done).toBe(
      "12件に「耳かき」を付けました",
    );
    expect(workBulkAssignMessages(bookmark, { changed: 2, failed: 0, total: 2 }).done).toBe(
      "2件をお気に入りに追加しました",
    );
  });

  it("変わった作品が無ければ「すでに」、失敗は別に伝える", () => {
    expect(workBulkAssignMessages(tag, { changed: 0, failed: 0, total: 2 })).toEqual({
      done: null,
      already: "すでに「耳かき」が付いています",
      failed: null,
    });
    expect(workBulkAssignMessages(bookmark, { changed: 0, failed: 3, total: 3 })).toEqual({
      done: null,
      already: null,
      failed: "3件は付けられませんでした",
    });
  });
});

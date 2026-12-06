import { describe, expect, it } from "vitest";
import {
  EMPTY_WORK_SELECTION,
  extendToWork,
  intersectWorkSelection,
  moveWorkCursor,
  resolveWorkSelection,
  selectAllWorks,
  selectOnlyWork,
  singleWorkSelection,
  targetWorkIds,
  toggleWork,
  urlWorkIdOfSelection,
} from "../../src/features/library/model/workSelection";
import { workSelectionScopeKey } from "../../src/features/library/model/folderWorksRequest";
import type { LibraryRoute } from "../../src/entities/navigation/model/appRoute";
import { buildWorksView } from "./fixtures/libraryNav";

const order = ["a", "b", "c", "d", "e"];
const ids = (selection: { ids: ReadonlySet<string> }) => [...selection.ids].sort();

describe("作品選択の状態遷移", () => {
  it("普通のクリックは移った先だけを選び、アンカーとカーソルにする", () => {
    expect(selectOnlyWork("c")).toEqual({ ids: new Set(["c"]), anchorId: "c", cursorId: "c" });
  });

  it("Ctrl/Cmd+クリックで追加・解除し、触った作品がアンカーとカーソルになる", () => {
    const added = toggleWork(singleWorkSelection("a"), "c");
    expect(ids(added)).toEqual(["a", "c"]);
    expect(added.anchorId).toBe("c");
    expect(added.cursorId).toBe("c");

    const removed = toggleWork(added, "a");
    expect(ids(removed)).toEqual(["c"]);
    expect(removed.anchorId).toBe("a");
  });

  it("Shift は、アンカーを動かさずアンカーから移った先までを選び直す", () => {
    const first = extendToWork(singleWorkSelection("b"), order, "d");
    expect(ids(first)).toEqual(["b", "c", "d"]);
    expect(first.anchorId).toBe("b");
    expect(first.cursorId).toBe("d");

    const back = extendToWork(first, order, "a");
    expect(ids(back)).toEqual(["a", "b"]);
    expect(back.anchorId).toBe("b");
    expect(back.cursorId).toBe("a");
  });

  it("Ctrl+クリックのあとの Shift は、追加した作品をアンカーにする", () => {
    const toggled = toggleWork(singleWorkSelection("a"), "c");
    expect(ids(extendToWork(toggled, order, "e"))).toEqual(["c", "d", "e"]);
  });

  it("アンカーが無い・一覧に無いときの Shift は移った先だけを選ぶ", () => {
    expect(ids(extendToWork(EMPTY_WORK_SELECTION, order, "c"))).toEqual(["c"]);
    expect(ids(extendToWork(singleWorkSelection("zz"), order, "c"))).toEqual(["c"]);
  });

  it("全選択は、カーソルの作品（無ければ先頭）をアンカーにする", () => {
    const withCursor = selectAllWorks(singleWorkSelection("c"), order);
    expect(ids(withCursor)).toEqual(order);
    expect(withCursor.anchorId).toBe("c");
    expect(selectAllWorks(EMPTY_WORK_SELECTION, order).anchorId).toBe("a");
    const focused = selectAllWorks(EMPTY_WORK_SELECTION, order, "d");
    expect([focused.anchorId, focused.cursorId]).toEqual(["d", "d"]);
    expect(selectAllWorks(singleWorkSelection("c"), order, "e").cursorId).toBe("e");
    expect(selectAllWorks(singleWorkSelection("c"), [])).toEqual(singleWorkSelection("c"));
  });

  it("積を取ると、無くなった作品が選択・アンカー・カーソルから外れる。変わらなければ同じ参照", () => {
    const selection = extendToWork(singleWorkSelection("b"), order, "d");
    const next = intersectWorkSelection(selection, new Set(["b", "c"]));
    expect(ids(next)).toEqual(["b", "c"]);
    expect(next.anchorId).toBe("b");
    expect(next.cursorId).toBeNull();
    expect(intersectWorkSelection(selection, new Set(order))).toBe(selection);
  });

  it("URL の work= と食い違う状態は単一選択に直し、2件以上の選択は work= が無いときだけ保つ", () => {
    const multi = toggleWork(singleWorkSelection("a"), "b");
    expect(resolveWorkSelection(multi, null)).toBe(multi);
    expect(resolveWorkSelection(multi, "c")).toEqual(singleWorkSelection("c"));
    expect(resolveWorkSelection(singleWorkSelection("a"), "a")).toEqual(singleWorkSelection("a"));
    expect(resolveWorkSelection(singleWorkSelection("a"), "b")).toEqual(singleWorkSelection("b"));
    expect(resolveWorkSelection(singleWorkSelection("a"), null)).toBe(EMPTY_WORK_SELECTION);
  });

  it("URL に載せるのは1件のときだけ", () => {
    expect(urlWorkIdOfSelection(EMPTY_WORK_SELECTION)).toBeNull();
    expect(urlWorkIdOfSelection(singleWorkSelection("a"))).toBe("a");
    expect(urlWorkIdOfSelection(toggleWork(singleWorkSelection("a"), "b"))).toBeNull();
  });

  it("作品への操作の対象は、選択の中なら選択全体、外ならその1件", () => {
    const selected = new Set(["a", "b"]);
    expect(targetWorkIds(selected, "b")).toEqual(["a", "b"]);
    expect(targetWorkIds(selected, "c")).toEqual(["c"]);
  });

  it("カーソルは選択の中の作品へだけ移り、選んでいる作品は変えない", () => {
    const selection = toggleWork(toggleWork(singleWorkSelection("a"), "b"), "c");
    const moved = moveWorkCursor(selection, "a");
    expect(moved).toEqual({ ids: selection.ids, anchorId: "a", cursorId: "a" });
    expect(moveWorkCursor(selection, "z")).toBe(selection);
  });
});

describe("選択の寿命のキー", () => {
  const view = (library: Partial<LibraryRoute>) => buildWorksView(library);

  it("並びでは変わらず、検索語・チップでは変わる", () => {
    const base = workSelectionScopeKey(view({}));
    expect(workSelectionScopeKey(view({ sort: "title-asc" }))).toBe(base);
    expect(workSelectionScopeKey(view({ q: "  " }))).toBe(base);
    expect(workSelectionScopeKey(view({ q: "雨" }))).not.toBe(base);
    expect(
      workSelectionScopeKey(view({ selectedTags: ["a"] as LibraryRoute["selectedTags"] })),
    ).not.toBe(base);
  });
});

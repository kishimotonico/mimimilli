import { describe, expect, it } from "vitest";
import { inListOrder } from "../../src/widgets/work-list/model/inListOrder";

describe("inListOrder", () => {
  it("選択の順ではなく一覧の表示順に並べ、一覧に無い作品は後ろへ回す", () => {
    expect(inListOrder(["c", "x", "a"], ["a", "b", "c"])).toEqual(["a", "c", "x"]);
  });
});

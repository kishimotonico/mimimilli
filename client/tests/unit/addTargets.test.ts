import { describe, expect, it } from "vitest";
import {
  addTargetCount,
  addTargets,
  filterAddTargets,
} from "../../src/entities/playlist/model/addTargets";
import { buildPlaylist } from "../helpers/playlists";

const playlists = [
  buildPlaylist({ id: "a", name: "雨の日", position: 0, createdAt: "2026-12-01T00:00:00.000Z" }),
  buildPlaylist({ id: "b", name: "耳かき", position: 1, pinned: true }),
  buildPlaylist({ id: "c", name: "寝る前", position: 2, pinned: true }),
  buildPlaylist({ id: "d", name: "非表示", position: 3, hidden: true }),
  buildPlaylist({
    id: "e",
    name: "最近",
    position: 4,
    lastAddedAt: "2026-12-10T00:00:00.000Z",
  }),
  buildPlaylist({ id: "f", name: "同じ日", position: 5, createdAt: "2026-12-01T00:00:00.000Z" }),
];

describe("addTargets", () => {
  it("ピン留めはサイドバーの順、ほかは最近足した順（無ければ作った日時、同じなら position）。非表示は出さない", () => {
    const targets = addTargets(playlists);
    expect(targets.pinned.map((p) => p.id)).toEqual(["b", "c"]);
    expect(targets.others.map((p) => p.id)).toEqual(["e", "a", "f"]);
    expect(addTargetCount(targets)).toBe(5);
  });

  it("絞り込みは畳んだ部分一致で、塊は保つ", () => {
    const byKanji = filterAddTargets(addTargets(playlists), "耳");
    expect(byKanji.pinned.map((p) => p.id)).toEqual(["b"]);
    expect(byKanji.others).toEqual([]);
    expect(filterAddTargets(addTargets(playlists), "  ").others).toHaveLength(3);
  });
});

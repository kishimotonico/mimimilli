import { describe, expect, it } from "vitest";
import type { Playlist } from "@mimimilli/shared";
import { groupPlaylists, placeInSlots } from "../../src/entities/playlist/model/sidebarGroups";
import {
  parseNavigationUrl,
  serializeNavigationUrl,
} from "../../src/entities/navigation/model/navigationUrl";

const row = (id: string, position: number, flags: Partial<Playlist> = {}): Playlist => ({
  id,
  name: id,
  position,
  pinned: false,
  hidden: false,
  createdAt: "2026-12-11T00:00:00+09:00",
  lastAddedAt: null,
  ...flags,
});

describe("groupPlaylists", () => {
  it("ピン留め・していないもの・非表示に分け、それぞれ position の順にする", () => {
    const groups = groupPlaylists([
      row("d", 3, { hidden: true }),
      row("c", 2),
      row("b", 1, { pinned: true }),
      row("a", 0),
    ]);
    expect(groups.pinned.map((p) => p.id)).toEqual(["b"]);
    expect(groups.others.map((p) => p.id)).toEqual(["a", "c"]);
    expect(groups.hidden.map((p) => p.id)).toEqual(["d"]);
  });
});

describe("placeInSlots", () => {
  it("塊の行が占めていた枠へ新しい順を当てはめ、ほかの枠は動かさない", () => {
    expect(placeInSlots(["a", "i", "u", "e"], ["a", "e"], ["e", "a"])).toEqual([
      "e",
      "i",
      "u",
      "a",
    ]);
  });
});

describe("/playlist/<id> の URL", () => {
  it("読み書きできる。階層が不正なら既定へ戻す", () => {
    const parsed = parseNavigationUrl("/playlist/abc");
    expect(parsed.state).toEqual({ mode: "playlist", playlistId: "abc" });
    expect(serializeNavigationUrl(parsed.state)).toBe("/playlist/abc");
    expect(parseNavigationUrl("/playlist").state.mode).toBe("library");
    expect(parseNavigationUrl("/playlist/a/b").state.mode).toBe("library");
  });
});

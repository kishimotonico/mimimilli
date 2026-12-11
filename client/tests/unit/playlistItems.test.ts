import { describe, expect, it } from "vitest";
import type { PlaylistItemView } from "@mimimilli/shared";
import {
  isNowPlayingItem,
  itemReason,
  moveItems,
  nextItemAfterRemoval,
  planItemMove,
  playableItems,
  toQueueItems,
  totalDurationSec,
} from "../../src/entities/playlist/model/playlistItems";

const item = (overrides: Partial<PlaylistItemView> & { id: string }): PlaylistItemView => ({
  ref: { kind: "work", workId: "w1" },
  addedAt: "2026-12-11T00:00:00Z",
  state: "ok",
  work: { title: "題", circleName: null, coverVersion: null },
  trackCount: 3,
  durationSec: 60,
  track: null,
  ...overrides,
});

describe("playlistItems", () => {
  it("灰色の項目は列から除き、参照をキューの項目にする", () => {
    const items = [
      item({ id: "a" }),
      item({ id: "b", state: "work_missing" }),
      item({ id: "c", ref: { kind: "track", workId: "w2", trackId: "t1" } }),
    ];
    expect(toQueueItems(playableItems(items))).toEqual([
      { kind: "work", workId: "w1" },
      { kind: "track", workId: "w2", trackId: "t1" },
    ]);
  });

  it("合計時間は再生できる項目だけを足し、長さの分からない項目があれば出さない", () => {
    expect(totalDurationSec([item({ id: "a" }), item({ id: "b", state: "unknown_work" })])).toBe(
      60,
    );
    expect(totalDurationSec([item({ id: "a" }), item({ id: "b", durationSec: null })])).toBeNull();
    expect(totalDurationSec([item({ id: "a", state: "work_error" })])).toBeNull();
    expect(totalDurationSec([])).toBeNull();
  });

  it("理由は灰色の項目だけにある", () => {
    expect(itemReason({ state: "ok" })).toBeNull();
    expect(itemReason({ state: "track_missing" })).toBe("作品にこのトラックがありません");
  });

  it("鳴っている印は、作品まるごとなら作品まるごとの項目、トラックなら参照が合う項目に付く", () => {
    const whole = item({ id: "a" });
    const track = item({ id: "b", ref: { kind: "track", workId: "w1", trackId: "t2" } });
    const wholeNow = { workId: "w1", trackId: "t1", whole: true };
    const trackNow = { workId: "w1", trackId: "t2", whole: false };
    expect(isNowPlayingItem(whole, wholeNow)).toBe(true);
    expect(isNowPlayingItem(whole, trackNow)).toBe(false);
    expect(isNowPlayingItem(track, trackNow)).toBe(true);
    expect(isNowPlayingItem(track, { ...trackNow, trackId: "t9" })).toBe(false);
    expect(isNowPlayingItem(item({ id: "c", state: "work_missing" }), wholeNow)).toBe(false);
    expect(isNowPlayingItem(whole, null)).toBe(false);
  });
});

describe("項目の並べ替えと取り外し", () => {
  const items = ["a", "b", "c", "d", "e"].map((id) => item({ id }));
  const idsOf = (list: readonly { id: string }[]) => list.map((entry) => entry.id).join("");

  it("動かす項目は今の並びの順を保って before の前へ入る。before が無ければ並びは変わらない", () => {
    expect(idsOf(moveItems(items, new Set(["e", "c"]), "a"))).toBe("ceabd");
    expect(idsOf(moveItems(items, new Set(["a", "c"]), null))).toBe("bdeac");
    expect(idsOf(moveItems(items, new Set(["a"]), "zzz"))).toBe("abcde");
  });

  it("落とす位置から before を決め、動かす項目自身は飛ばし、並びが変わらないなら null", () => {
    const plan = planItemMove(items, new Set(["b", "d"]), 3);
    expect(plan?.before).toBe("e");
    expect(idsOf(plan?.next ?? [])).toBe("acbde");
    expect(planItemMove(items, new Set(["b"]), 1)).toBeNull();
    expect(planItemMove(items, new Set(["b"]), 2)).toBeNull();
    expect(planItemMove(items, new Set(["a", "b"]), 5)?.before).toBeNull();
  });

  it("外したあとの選択は、外した最後の行より後ろの残った行、無ければ手前の行", () => {
    const order = ["a", "b", "c", "d", "e"];
    expect(nextItemAfterRemoval(order, new Set(["b", "c"]))).toBe("d");
    expect(nextItemAfterRemoval(order, new Set(["d", "e"]))).toBe("c");
    expect(nextItemAfterRemoval(order, new Set(order))).toBeNull();
  });
});

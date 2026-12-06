import { describe, expect, it } from "vitest";
import {
  settleActiveTab,
  type ActiveTabState,
  type ScanTabCounts,
} from "../../src/features/scan/ui/scanModal/scanTabs";

const counts = (overrides: Partial<ScanTabCounts> = {}): ScanTabCounts => ({
  unregistered: 0,
  needsAttention: 0,
  newWorks: 0,
  updated: 0,
  ...overrides,
});

const state = (overrides: Partial<ActiveTabState> = {}): ActiveTabState => ({
  tab: null,
  seenRefreshed: 0,
  moveNeeded: false,
  ...overrides,
});

describe("settleActiveTab", () => {
  it("着地が決まるまでは何も選ばず、決まったら着地のタブを選ぶ", () => {
    const waiting = state();
    expect(settleActiveTab(waiting, { landing: null, counts: counts(), refreshed: 0 })).toBe(
      waiting,
    );

    const next = settleActiveTab(waiting, {
      landing: "needsAttention",
      counts: counts({ needsAttention: 2 }),
      refreshed: 0,
    });
    expect(next.tab).toBe("needsAttention");
  });

  it("変化がなければ同じ参照を返す", () => {
    const settled = state({ tab: "unregistered", seenRefreshed: 3 });
    expect(
      settleActiveTab(settled, {
        landing: "unregistered",
        counts: counts({ unregistered: 1 }),
        refreshed: 3,
      }),
    ).toBe(settled);
  });

  it("完了を見たとき今のタブが空なら、着地が決まっているその場で移る", () => {
    const next = settleActiveTab(state({ tab: "unregistered", seenRefreshed: 0 }), {
      landing: "newWorks",
      counts: counts({ newWorks: 3 }),
      refreshed: 1,
    });
    expect(next).toEqual({ tab: "newWorks", seenRefreshed: 1, moveNeeded: false });
  });

  it("着地が決まらないあいだは移動を覚えておき、決まった時点で移る", () => {
    const pending = settleActiveTab(state({ tab: "unregistered", seenRefreshed: 0 }), {
      landing: null,
      counts: counts(),
      refreshed: 1,
    });
    expect(pending).toEqual({ tab: "unregistered", seenRefreshed: 1, moveNeeded: true });

    const moved = settleActiveTab(pending, {
      landing: "updated",
      counts: counts({ updated: 1 }),
      refreshed: 1,
    });
    expect(moved).toEqual({ tab: "updated", seenRefreshed: 1, moveNeeded: false });
  });

  it("今のタブに件数があれば、完了を見ても動かさない", () => {
    const next = settleActiveTab(state({ tab: "unregistered", seenRefreshed: 0 }), {
      landing: "newWorks",
      counts: counts({ unregistered: 2, newWorks: 3 }),
      refreshed: 1,
    });
    expect(next).toEqual({ tab: "unregistered", seenRefreshed: 1, moveNeeded: false });
  });

  it("保留の移動は、そのあいだにタブへ件数が入れば取り消す", () => {
    const next = settleActiveTab(state({ tab: "unregistered", moveNeeded: true }), {
      landing: "newWorks",
      counts: counts({ unregistered: 1, newWorks: 3 }),
      refreshed: 0,
    });
    expect(next).toEqual({ tab: "unregistered", seenRefreshed: 0, moveNeeded: false });
  });
});

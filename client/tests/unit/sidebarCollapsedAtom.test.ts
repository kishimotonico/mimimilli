import { afterEach, describe, expect, it, vi } from "vitest";
import { createStore } from "jotai";
import {
  parseCollapsedIds,
  setSidebarSectionCollapsedAtom,
  sidebarCollapsedAtom,
} from "../../src/shared/ui/sidebar/model/sidebarCollapsedAtom";

const KEY = "mimimilli:sidebarCollapsed";

afterEach(() => localStorage.clear());

describe("畳む節の保存", () => {
  it("文字列の配列だけを受け、それ以外は全部開く既定に戻す", () => {
    expect(parseCollapsedIds(["library"])).toEqual(["library"]);
    for (const broken of [null, {}, 1, "library", [1], ["a", null]]) {
      expect(parseCollapsedIds(broken)).toEqual([]);
    }
  });

  it("起動時に保存された値を初回の描画から読み、壊れた値は既定にする", async () => {
    const load = async () => {
      vi.resetModules();
      const module = await import("../../src/shared/ui/sidebar/model/sidebarCollapsedAtom");
      return createStore().get(module.sidebarCollapsedAtom);
    };
    localStorage.setItem(KEY, JSON.stringify({ library: true }));
    expect(await load()).toEqual([]);
    localStorage.setItem(KEY, JSON.stringify(["playlists"]));
    expect(await load()).toEqual(["playlists"]);
  });

  it("節ごとに畳む・開くを保存する", () => {
    const store = createStore();
    store.set(setSidebarSectionCollapsedAtom, { id: "library", collapsed: true });
    store.set(setSidebarSectionCollapsedAtom, { id: "playlists", collapsed: true });
    store.set(setSidebarSectionCollapsedAtom, { id: "library", collapsed: false });
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(["playlists"]);
  });
});

import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";

/** 畳んでいるサイドバーの節の ID。端末ごとに保存する */
export const sidebarCollapsedAtom = atomWithStorage<readonly string[]>(
  "mimimilli:sidebarCollapsed",
  [],
);

export const setSidebarSectionCollapsedAtom = atom(
  null,
  (get, set, update: { id: string; collapsed: boolean }) => {
    const rest = get(sidebarCollapsedAtom).filter((id) => id !== update.id);
    set(sidebarCollapsedAtom, update.collapsed ? [...rest, update.id] : rest);
  },
);

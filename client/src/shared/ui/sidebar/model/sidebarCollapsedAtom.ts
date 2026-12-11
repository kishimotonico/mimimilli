import { atom } from "jotai";
import { atomWithStorage, createJSONStorage } from "jotai/utils";

const EMPTY: readonly string[] = [];

/** 文字列の配列でない値は既定（全部開く）に戻す */
export function parseCollapsedIds(value: unknown): readonly string[] {
  return Array.isArray(value) && value.every((id) => typeof id === "string") ? value : EMPTY;
}

const jsonStorage = createJSONStorage<readonly string[]>(() => localStorage);

const storage: typeof jsonStorage = {
  ...jsonStorage,
  getItem: (key, initialValue) => parseCollapsedIds(jsonStorage.getItem(key, initialValue)),
  subscribe: jsonStorage.subscribe
    ? (key, callback, initialValue) =>
        jsonStorage.subscribe!(key, (value) => callback(parseCollapsedIds(value)), initialValue)
    : undefined,
};

/** 畳んでいるサイドバーの節の ID。端末ごとに保存する。再読み込みで開いて見えないよう、初回から読む */
export const sidebarCollapsedAtom = atomWithStorage<readonly string[]>(
  "mimimilli:sidebarCollapsed",
  EMPTY,
  storage,
  { getOnInit: true },
);

export const setSidebarSectionCollapsedAtom = atom(
  null,
  (get, set, update: { id: string; collapsed: boolean }) => {
    const rest = get(sidebarCollapsedAtom).filter((id) => id !== update.id);
    set(sidebarCollapsedAtom, update.collapsed ? [...rest, update.id] : rest);
  },
);

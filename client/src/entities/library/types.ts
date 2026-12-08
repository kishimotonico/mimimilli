export type { SortId, GroupValueItem, SmartFolder } from "@mimimilli/shared";
import type { SortId } from "@mimimilli/shared";

export const SORT_OPTIONS: { id: SortId; label: string; short: string }[] = [
  { id: "added-desc", label: "追加日（新しい順）", short: "追加日 ↓" },
  { id: "added-asc", label: "追加日（古い順）", short: "追加日 ↑" },
  { id: "title-asc", label: "タイトル（A→Z）", short: "タイトル ↑" },
  { id: "title-desc", label: "タイトル（Z→A）", short: "タイトル ↓" },
  { id: "duration-desc", label: "再生時間（長い順）", short: "再生時間 ↓" },
  { id: "duration-asc", label: "再生時間（短い順）", short: "再生時間 ↑" },
  { id: "last-played", label: "最近再生した順", short: "最近再生" },
  { id: "random", label: "ランダム", short: "ランダム" },
  { id: "id-asc", label: "ID順", short: "ID ↑" },
];

export type ViewMode = "list" | "grid";

import { headingRuns, type EntryId, type QueueEntry } from "../../../entities/player/model/queue";

export type QueueRowPosition = "played" | "current" | "upcoming";

export interface QueueHeadingItem {
  kind: "heading";
  /** 一覧の識別子（HeadingRun.id） */
  key: string;
  /** 見出しの開閉を覚える鍵（HeadingRun.collapseKey） */
  collapseKey: string;
  workId: string | null;
  entryIds: EntryId[];
  first: QueueEntry;
  open: boolean;
  /** まとまりが現在の項目を含むとき、その項目 */
  current: QueueEntry | null;
  allPlayed: boolean;
}

export interface QueueRowItem {
  kind: "row";
  key: string;
  entry: QueueEntry;
  headingKey: string;
  /** まとまりの中の順（1から） */
  ordinal: number;
  position: QueueRowPosition;
}

export type QueueListItem = QueueHeadingItem | QueueRowItem;

/** キューを、同じ作品が続くところの見出しと、開いた見出しの下の行に並べる */
export function buildQueueList(
  entries: readonly QueueEntry[],
  cursorId: EntryId | null,
  collapsed: ReadonlySet<string>,
): QueueListItem[] {
  const byId = new Map(entries.map((entry, index) => [entry.id, { entry, index }]));
  const cursorIndex = cursorId === null ? -1 : (byId.get(cursorId)?.index ?? -1);
  const items: QueueListItem[] = [];
  for (const run of headingRuns(entries)) {
    const members = run.entryIds.map((id) => byId.get(id)!);
    const first = members[0]!;
    const key = run.id;
    const open = !collapsed.has(run.collapseKey);
    const current = members.find((member) => member.index === cursorIndex)?.entry ?? null;
    items.push({
      kind: "heading",
      key,
      collapseKey: run.collapseKey,
      workId: run.workId,
      entryIds: run.entryIds,
      first: first.entry,
      open,
      current,
      allPlayed: members[members.length - 1]!.index < cursorIndex,
    });
    if (!open) continue;
    members.forEach(({ entry, index }, offset) => {
      items.push({
        kind: "row",
        key: `r:${entry.id}`,
        entry,
        headingKey: key,
        ordinal: offset + 1,
        position: index < cursorIndex ? "played" : index === cursorIndex ? "current" : "upcoming",
      });
    });
  }
  return items;
}

/** 開いたときにスクロールして寄せる項目。現在の行、閉じた見出しの中ならその見出し */
export function currentItemIndex(items: readonly QueueListItem[]): number {
  return items.findIndex((item) =>
    item.kind === "row" ? item.position === "current" : !item.open && item.current !== null,
  );
}

export type DropEdge = "before" | "after";

/**
 * 落とした先から、moveEntries に渡す「この項目の直前へ」を決める。null は末尾。
 * 開いた見出しの後ろは、その見出しの最初の行の前。閉じた見出しの後ろは、まとまりの後ろ
 */
export function dropBeforeId(
  entries: readonly QueueEntry[],
  target: QueueListItem,
  edge: DropEdge,
): EntryId | null {
  const after = (entryId: EntryId) => {
    const index = entries.findIndex((entry) => entry.id === entryId);
    return entries[index + 1]?.id ?? null;
  };
  if (target.kind === "row") return edge === "before" ? target.entry.id : after(target.entry.id);
  if (edge === "before" || target.open) return target.entryIds[0]!;
  return after(target.entryIds[target.entryIds.length - 1]!);
}

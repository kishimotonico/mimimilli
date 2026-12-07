// パレットの候補の組み立て（ADR-0049「Ctrl+K のパレット」）。並びは常に ビュー → タグ → 作品 → 一覧を絞る。
import {
  formatKeyword,
  japaneseSortKey,
  type KeywordTerm,
  type LibraryLookupResponse,
  type NormalizedTag,
  type SmartFolder,
  type TagPath,
  type WorkListItem,
} from "@mimimilli/shared";

const VIEW_LIMIT_TYPED = 3;
const VIEW_LIMIT_EMPTY = 5;
const RECENT_LIMIT = 5;

export type PaletteRow =
  | { kind: "view"; value: string; folderId: string; label: string }
  | { kind: "tag"; value: string; tag: NormalizedTag; count: number }
  | { kind: "under"; value: string; path: TagPath; count: number }
  | { kind: "work"; value: string; workId: string; title: string; rjCode: string | null }
  | {
      kind: "narrow";
      value: string;
      terms: KeywordTerm[];
      /** 打った語（`耳かき -雨`） */
      text: string;
      /** 絞る先の名前（保持している一覧。値一覧からは「すべて」） */
      destination: string;
      /** 絞った結果の作品数。数えられるまで null */
      count: number | null;
      /** 一覧が読み込めていて絞れるか */
      enabled: boolean;
    };

export interface PaletteGroup {
  heading: string;
  rows: PaletteRow[];
  /** 行の代わりに出す一言（ビューの読み込み中など） */
  note?: string;
}

/** lookup・ビューの絞り込みに使う語。除外でない最後の語（打っている語） */
export function lookupTermOf(terms: readonly KeywordTerm[]): string | null {
  for (let i = terms.length - 1; i >= 0; i--) {
    if (!terms[i]!.exclude) return terms[i]!.text;
  }
  return null;
}

/** 定義の名前を japaneseSortKey で畳んで部分一致。サイドバーの順 */
export function viewRows(
  folders: readonly SmartFolder[],
  term: string | null,
  limit: number,
): PaletteRow[] {
  const key = term === null ? null : japaneseSortKey(term);
  return folders
    .filter((folder) => key === null || japaneseSortKey(folder.name).includes(key))
    .slice(0, limit)
    .map((folder) => ({
      kind: "view" as const,
      value: `view:${folder.id}`,
      folderId: folder.id,
      label: folder.name,
    }));
}

function workRow(
  prefix: "work" | "recent",
  work: { id: string; title: string; rjCode: string | null },
): PaletteRow {
  return {
    kind: "work",
    value: `${prefix}:${work.id}`,
    workId: work.id,
    title: work.title,
    rjCode: work.rjCode,
  };
}

export interface NarrowInfo {
  destination: string;
  /** 絞った結果の作品数。数えられるまで null */
  count: number | null;
  enabled: boolean;
}

export interface CandidateSources {
  terms: readonly KeywordTerm[];
  /** 一覧が読み込めていないとき null */
  folders: readonly SmartFolder[] | null;
  lookup: LibraryLookupResponse | null;
  narrow: NarrowInfo;
  /** 最近再生した作品（再生日時の新しい順） */
  recent: readonly Pick<WorkListItem, "id" | "title" | "lastPlayedAt" | "dlsite">[];
}

export function buildCandidates({
  terms,
  folders,
  lookup,
  narrow,
  recent,
}: CandidateSources): PaletteGroup[] {
  const groups: PaletteGroup[] = [];
  if (terms.length === 0) {
    groups.push(viewGroup(folders, null, VIEW_LIMIT_EMPTY));
    const played = recent.filter((work) => work.lastPlayedAt !== null).slice(0, RECENT_LIMIT);
    if (played.length > 0) {
      groups.push({
        heading: "最近再生",
        rows: played.map((work) =>
          workRow("recent", { id: work.id, title: work.title, rjCode: work.dlsite.rjCode }),
        ),
      });
    }
    return groups;
  }
  const term = lookupTermOf(terms);
  if (term !== null) {
    const views = viewGroup(folders, term, VIEW_LIMIT_TYPED);
    if (views.rows.length > 0 || views.note) groups.push(views);
  }
  if (lookup) {
    const tagRows: PaletteRow[] = [];
    if (lookup.under) {
      tagRows.push({
        kind: "under",
        value: `under:${lookup.under.path}`,
        path: lookup.under.path,
        count: lookup.under.count,
      });
    }
    for (const { tag, count } of lookup.tags) {
      tagRows.push({ kind: "tag", value: `tag:${tag}`, tag, count });
    }
    if (tagRows.length > 0) groups.push({ heading: "タグ", rows: tagRows });
    if (lookup.works.length > 0) {
      groups.push({ heading: "作品", rows: lookup.works.map((work) => workRow("work", work)) });
    }
  }
  groups.push({
    heading: "一覧を絞る",
    rows: [
      {
        kind: "narrow",
        value: "narrow",
        terms: [...terms],
        text: formatKeyword(terms),
        ...narrow,
      },
    ],
  });
  return groups;
}

function viewGroup(
  folders: readonly SmartFolder[] | null,
  term: string | null,
  limit: number,
): PaletteGroup {
  if (folders === null) return { heading: "ビュー", rows: [], note: "読み込み中" };
  return { heading: "ビュー", rows: viewRows(folders, term, limit) };
}

/** 選択を戻す先。先頭の行。「一覧を絞る」は末尾なので、ほかの行があればそちらを先頭にする */
export function firstRow(groups: readonly PaletteGroup[]): PaletteRow | null {
  const rows = groups.flatMap((group) => group.rows);
  return rows.find((row) => row.kind !== "narrow") ?? rows[0] ?? null;
}

export function allRows(groups: readonly PaletteGroup[]): PaletteRow[] {
  return groups.flatMap((group) => group.rows);
}

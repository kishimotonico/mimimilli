// パレットの lookup（GET /library/lookup）の照合の定義。real（SQL）と fixture が同じ結果になるよう、キー・順位・under はここに置く。
import {
  compareUtf8Bytes,
  japaneseSortKey,
  LIBRARY_LOOKUP_LIMIT,
  type LibraryLookupResponse,
  type NormalizedTag,
  type PathCount,
  type TagPath,
  type TagPrefix,
  type WorkSummary,
} from "@mimimilli/shared";
import { normalizeRjCode } from "./worksQuery.ts";

const RJ_QUERY_PATTERN = /^(RJ|VJ)?\d{6,8}$/i;

export interface LookupKeys {
  /** japaneseSortKey で畳んだ入力 */
  key: string;
  /** RJ・VJ の完全一致に使う数字の部分。RJ コードの形でなければ null */
  rj: string | null;
}

export function lookupKeys(q: string): LookupKeys {
  const trimmed = q.normalize("NFKC").trim();
  return {
    key: japaneseSortKey(trimmed),
    rj: RJ_QUERY_PATTERN.test(trimmed) ? normalizeRjCode(trimmed) : null,
  };
}

/** 作品の順位。0: RJ コードの完全一致、1: タイトルの前方一致、2: 部分一致。当たらなければ null */
export function workRank(
  titleKey: string,
  rjCode: string | null,
  keys: LookupKeys,
): 0 | 1 | 2 | null {
  if (keys.rj !== null && rjCode !== null && normalizeRjCode(rjCode) === keys.rj) return 0;
  const at = titleKey.indexOf(keys.key);
  if (at < 0) return null;
  return at === 0 ? 1 : 2;
}

/** 畳んだ文字列が prefix 名かラベルと一致するか */
function matchesPrefix(
  keys: LookupKeys,
  prefixes: readonly Pick<TagPrefix, "prefix" | "label">[],
): Pick<TagPrefix, "prefix" | "label"> | undefined {
  return prefixes.find(
    ({ prefix, label }) =>
      japaneseSortKey(label) === keys.key || japaneseSortKey(prefix) === keys.key,
  );
}

/**
 * 入力がパスか prefix のラベルに当たれば、そのパターンと作品数。畳んだ文字列の完全一致のみ。パスが先、prefix のラベルが次。
 * 全作品のパスごとの数え直しは重いので、当たりうるとき（prefix に当たる、またはそのパスの配下のタグがある）だけ pathCounts を呼ぶ
 */
export function matchUnder(
  keys: LookupKeys,
  prefixes: readonly Pick<TagPrefix, "prefix" | "label">[],
  hasTagUnderKey: boolean,
  pathCountsOfAllWorks: () => readonly PathCount[],
): LibraryLookupResponse["under"] {
  if (!hasTagUnderKey && matchesPrefix(keys, prefixes) === undefined) return null;
  const pathCounts = pathCountsOfAllWorks();
  const byPath = pathCounts.find(({ path }) => japaneseSortKey(path) === keys.key);
  if (byPath) return { path: byPath.path as TagPath, count: byPath.count };
  const labelled = matchesPrefix(keys, prefixes);
  if (!labelled) return null;
  const counted = pathCounts.find(({ path }) => path === labelled.prefix);
  return counted ? { path: counted.path as TagPath, count: counted.count } : null;
}

/** fixture 用。全作品から tags・works を引く（real の SQL と同じ並び・同じ件数） */
export function lookupFromWorks(
  works: readonly WorkSummary[],
  keys: LookupKeys,
): Pick<LibraryLookupResponse, "tags" | "works"> {
  const counts = new Map<string, number>();
  for (const work of works) {
    for (const tag of new Set(work.tags)) {
      if (japaneseSortKey(tag).includes(keys.key)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  const tags = [...counts.entries()]
    .sort(([a, x], [b, y]) => y - x || compareUtf8Bytes(a, b))
    .slice(0, LIBRARY_LOOKUP_LIMIT)
    .map(([tag, count]) => ({ tag: tag as NormalizedTag, count }));

  const ranked = works.flatMap((work) => {
    const titleKey = japaneseSortKey(work.title);
    const rank = workRank(titleKey, work.dlsite.rjCode, keys);
    return rank === null ? [] : [{ work, rank, titleKey }];
  });
  ranked.sort(
    (a, b) =>
      a.rank - b.rank ||
      compareUtf8Bytes(a.titleKey, b.titleKey) ||
      compareUtf8Bytes(a.work.id, b.work.id),
  );
  return {
    tags,
    works: ranked.slice(0, LIBRARY_LOOKUP_LIMIT).map(({ work }) => ({
      id: work.id,
      title: work.title,
      rjCode: work.dlsite.rjCode,
    })),
  };
}

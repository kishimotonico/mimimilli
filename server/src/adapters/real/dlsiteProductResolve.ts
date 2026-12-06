import {
  canonicalDlsiteProductCode,
  type DlsiteFetchResult,
  type DlsiteWorkInfo,
} from "@mimimilli/shared";
import {
  dlsiteInfoRevision,
  usableDlsiteOf,
  type DlsiteProductResolution,
} from "../../core/dlsiteCacheResolution.ts";
import type { DlsiteParser } from "./dlsite.ts";
import type { DlsiteCache } from "./dlsiteCache.ts";

function parseErrorResult(key: string): DlsiteFetchResult {
  return {
    ok: false,
    kind: "parse_error",
    message: `DLsiteのHTMLを解析できませんでした（${key}）`,
  };
}

export type DlsiteProductResolver = (productCode: string) => DlsiteProductResolution;

/**
 * 通常取得の判断（`resolveHead`）に解析結果を合わせる。取得時に保存した解析結果が
 * snapshotと同じ時点・同じパーサーの版であればそれを使い、無いときだけ本文を展開して解析して書き戻す。
 */
export function createDlsiteProductResolver(
  cache: DlsiteCache,
  parser: DlsiteParser,
): DlsiteProductResolver {
  return (productCode) => {
    const key = canonicalDlsiteProductCode(productCode);
    const head = cache.resolveHead({ productCode: key });
    if (head.kind !== "html") return head;
    const revision = dlsiteInfoRevision(head.fetchedAt, parser.version);
    const stored = cache.readParsed({ productCode: key });
    if (
      stored &&
      stored.contentFetchedAt === head.fetchedAt &&
      stored.parserVersion === parser.version
    ) {
      return {
        ...head,
        revision,
        result: stored.info ? { ok: true, info: stored.info } : parseErrorResult(key),
      };
    }
    const resolution = cache.resolve({ productCode: key });
    if (resolution.kind !== "html") return resolution;
    const result = parser.parse(resolution.html, key);
    cache.writeParsed({ productCode: key }, resolution.fetchedAt, {
      parserVersion: parser.version,
      info: result.ok ? result.info : null,
    });
    const next = cache.resolveHead({ productCode: key });
    if (next.kind !== "html") return next;
    return { ...next, revision, result };
  };
}

/** 追加・適用で使えるDLsite情報。TTL内のsnapshotを解析できたときだけ返す。
 *  revision は解決結果の revision（取得時刻とパーサー版の組） */
export function readUsableDlsite(
  resolve: DlsiteProductResolver,
  productCode: string,
): { info: DlsiteWorkInfo; revision: string } | null {
  return usableDlsiteOf(resolve(productCode));
}

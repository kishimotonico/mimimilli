// DLsite 取得キャッシュの判定規則。real（SQLite の2表）と fixture（インメモリの2つの Map）が同じ規則で解決する。
import {
  dlsiteFetchStateOfResolution,
  type DlsiteCacheResolutionHead,
  type DlsiteFetchResult,
  type DlsiteFetchState,
  type DlsiteHtmlOutcome,
  type DlsiteWorkInfo,
} from "@mimimilli/shared";

type NonHtmlResolution = Exclude<DlsiteCacheResolutionHead, { kind: "html" }>;

/** キャッシュの判断に、解析結果を足した解決結果。htmlの分岐は本文ではなく解析結果を持つ */
export type DlsiteProductResolution =
  | NonHtmlResolution
  | {
      kind: "html";
      outcome: DlsiteHtmlOutcome;
      fetchedAt: number;
      expiresAt: number;
      /** 解析結果の取得時刻とパーサー版の組。適用の照合値で、中身は呼び出し側が解釈しない */
      revision: string;
      result: DlsiteFetchResult;
    };

/**
 * 取得時の記録から通常取得の判断を決める。有効（期限内）な失敗の記録を先に返し、
 * なければ snapshot が無いときは miss（not_cached）、期限切れは miss（ttl_expired）、期限内なら html
 */
export function resolveDlsiteCacheHead(
  records: {
    failure: Extract<DlsiteCacheResolutionHead, { kind: "failure" }> | null;
    snapshot: Extract<DlsiteCacheResolutionHead, { kind: "html" }> | null;
  },
  now: number,
): DlsiteCacheResolutionHead {
  const { failure, snapshot } = records;
  if (failure && failure.expiresAt > now) return failure;
  if (!snapshot) return { kind: "miss", reason: "not_cached" };
  if (snapshot.expiresAt <= now) return { kind: "miss", reason: "ttl_expired" };
  return snapshot;
}

/** snapshot を解析できなかったときの取得結果 */
export function dlsiteParseErrorResult(productCode: string): DlsiteFetchResult {
  return {
    ok: false,
    kind: "parse_error",
    message: `DLsiteのHTMLを解析できませんでした（${productCode}）`,
  };
}

/** 解析結果の取得時刻とパーサー版の組。適用の照合値 */
export function dlsiteInfoRevision(fetchedAt: number, parserVersion: number): string {
  return `${fetchedAt}:${parserVersion}`;
}

/** 追加・適用で使えるDLsite情報。TTL内のsnapshotを解析できたときだけ返す */
export function usableDlsiteOf(
  resolution: DlsiteProductResolution,
): { info: DlsiteWorkInfo; revision: string } | null {
  if (resolution.kind !== "html" || !resolution.result.ok) return null;
  return { info: resolution.result.info, revision: resolution.revision };
}

/** snapshotの状態は解析結果で決める。outcomeがokでも解析に失敗すれば失敗、parse_errorでも読み直して解析できれば取得済み */
export function dlsiteFetchStateOfProductResolution(
  resolution: DlsiteProductResolution,
): DlsiteFetchState {
  if (resolution.kind === "html") return resolution.result.ok ? "fetched" : "failed";
  return dlsiteFetchStateOfResolution(resolution);
}

/** 強制取得がキャッシュを使わず取り直す解決結果。失敗の記録と、解析に失敗した snapshot が対象 */
export function dlsiteForceRefetches(resolution: DlsiteProductResolution): boolean {
  return (
    resolution.kind === "failure" ||
    (resolution.kind === "html" && dlsiteFetchStateOfProductResolution(resolution) === "failed")
  );
}

/** キャッシュから返せる取得結果。missのときはnull（通信が要る） */
export function dlsiteFetchResultOfProductResolution(
  resolution: DlsiteProductResolution,
  productCode: string,
): DlsiteFetchResult | null {
  if (resolution.kind === "miss") return null;
  if (resolution.kind === "failure") {
    return {
      ok: false,
      kind: resolution.outcome,
      message: `DLsite取得キャッシュ: ${resolution.outcome}（${productCode}）`,
    };
  }
  return resolution.result;
}

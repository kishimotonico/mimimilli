// 条件付きGET・Range の前提条件（If-None-Match / If-Modified-Since / If-Range）の判定。

export interface CacheValidators {
  etag: string;
  /** 元ファイルの更新時刻。HTTP-dateへ出すときは秒に切り捨てる。If-Modified-Sinceとは切り捨て前の値で比べ、同じ秒内の更新を304にしない。 */
  lastModifiedMs: number;
}

export function validatorHeaders(validators: CacheValidators): Record<string, string> {
  return {
    ETag: validators.etag,
    "Last-Modified": new Date(toHttpDateMs(validators.lastModifiedMs)).toUTCString(),
  };
}

function toHttpDateMs(ms: number): number {
  return Math.floor(ms / 1000) * 1000;
}

/** If-None-Matchはweak比較。ヘッダーが存在する場合はIMSを評価しない。 */
export function isNotModified(
  ifNoneMatch: string | undefined,
  ifModifiedSince: string | undefined,
  validators: CacheValidators,
): boolean {
  if (ifNoneMatch !== undefined) return etagMatches(ifNoneMatch, validators.etag);
  if (ifModifiedSince === undefined) return false;
  const modifiedSince = Date.parse(ifModifiedSince);
  return !Number.isNaN(modifiedSince) && validators.lastModifiedMs <= modifiedSince;
}

/** If-Range が無ければ Range をそのまま使う。ETag形のときだけ strong 比較し、日付形は不一致として Range を無視させる。 */
export function ifRangeAllowsRange(ifRange: string | undefined, etag: string): boolean {
  if (ifRange === undefined) return true;
  const candidate = ifRange.trim();
  return candidate.startsWith('"') && candidate === etag;
}

function etagMatches(header: string, current: string): boolean {
  const currentOpaque = stripWeakPrefix(current);
  return header.split(",").some((candidate) => {
    const trimmed = candidate.trim();
    return trimmed === "*" || stripWeakPrefix(trimmed) === currentOpaque;
  });
}

function stripWeakPrefix(etag: string): string {
  return etag.replace(/^W\//i, "");
}

// 追加年のグループ分けの境。最古〜最新の追加日の年を、サーバーのタイムゾーンの1月1日 0:00 で区切る。
import { localDayStartUtc, yearInZone } from "./localDay.ts";

export interface YearBucket {
  year: string;
  /** この年の始まり（含む）。次の年の始まりまでが範囲 */
  startIso: string;
}

/** 古い順。最古の追加日の年から最新の追加日の年まで、間の年も含めて返す。addedAt は登録時刻（現在時刻）なので年の範囲は丸めない */
export function yearBuckets(
  minAddedAt: string,
  maxAddedAt: string,
  timeZone: string,
): YearBucket[] {
  const first = yearInZone(Date.parse(minAddedAt), timeZone);
  const last = yearInZone(Date.parse(maxAddedAt), timeZone);
  const buckets: YearBucket[] = [];
  for (let year = first; year <= last; year++) {
    buckets.push({
      year: String(year),
      startIso: new Date(localDayStartUtc(`${year}-01-01`, timeZone)).toISOString(),
    });
  }
  return buckets;
}

/** addedAt が属する年。buckets は addedAt の最小・最大から作ったものを渡す（最初の年が下限） */
export function yearOf(buckets: YearBucket[], addedAt: string): string {
  for (let i = buckets.length - 1; i > 0; i--) {
    if (addedAt >= buckets[i]!.startIso) return buckets[i]!.year;
  }
  return buckets[0]!.year;
}

import { hasRjCode, type DlsiteState } from "@mimimilli/shared";
import { DLSITE_LINKAGE_STATUS_LABEL } from "../../../../entities/work/workStatusLabel";

const pad2 = (value: number) => String(value).padStart(2, "0");

const dateKey = (date: Date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
const timeText = (date: Date) => `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;

/** 追加日。2026-09-14 の形 */
export function formatAddedDate(iso: string): string {
  return dateKey(new Date(iso));
}

/** 最後に再生した日時。今日・昨日は「今日 21:04」の形、それ以前は「2026-09-14 21:04」。履歴が無ければ「—」 */
export function formatLastPlayed(iso: string | null, now: Date = new Date()): string {
  if (iso === null) return "—";
  const date = new Date(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const day =
    dateKey(date) === dateKey(now)
      ? "今日"
      : dateKey(date) === dateKey(yesterday)
        ? "昨日"
        : dateKey(date);
  return `${day} ${timeText(date)}`;
}

/** DLsite連携の状態を1行で。連携済みはRJコードだけ、それ以外は状態を添える */
export function formatDlsiteSummary(dlsite: DlsiteState): { text: string; isValue: boolean } {
  const label = DLSITE_LINKAGE_STATUS_LABEL[dlsite.status];
  if (!hasRjCode(dlsite)) return { text: label, isValue: false };
  return {
    text:
      dlsite.status === "applied" || dlsite.status === "none"
        ? dlsite.rjCode
        : `${dlsite.rjCode} · ${label}`,
    isValue: true,
  };
}

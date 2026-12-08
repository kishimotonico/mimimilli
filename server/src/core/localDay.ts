// タイムゾーンの暦日を UTC の時刻の境に直す。日付ライブラリは使わず Intl の壁時計だけで求める。

const DAY_MS = 86_400_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterOf(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function wallClockAt(utcMs: number, timeZone: string): WallClock {
  const fields: Record<string, number> = {};
  for (const part of formatterOf(timeZone).formatToParts(new Date(utcMs))) {
    if (part.type !== "literal") fields[part.type] = Number(part.value);
  }
  return fields as unknown as WallClock;
}

function offsetMs(utcMs: number, timeZone: string): number {
  const w = wallClockAt(utcMs, timeZone);
  const wallAsUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return wallAsUtc - Math.floor(utcMs / 1000) * 1000;
}

/** タイムゾーンでの年（1月1日 0:00 の境で切る） */
export function yearInZone(utcMs: number, timeZone: string): number {
  return wallClockAt(utcMs, timeZone).year;
}

/**
 * その日（YYYY-MM-DD）の 0:00 の UTC エポックミリ秒。
 * 0:00 が無い日（夏時間で飛ぶ）は遅いほう、0:00 が2回ある日は早いほうを返す。
 */
export function localDayStartUtc(date: string, timeZone: string): number {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const t0 = Date.UTC(year, month - 1, day);
  // 前後の日のオフセットで候補を作る。0:00 を跨ぐ切り替えの前後どちらのオフセットでも、答えがどちらかに入る
  const candidates = [t0 - offsetMs(t0 - DAY_MS, timeZone), t0 - offsetMs(t0 + DAY_MS, timeZone)];
  const atMidnight = candidates.filter((candidate) => {
    const w = wallClockAt(candidate, timeZone);
    return (
      w.year === year &&
      w.month === month &&
      w.day === day &&
      w.hour === 0 &&
      w.minute === 0 &&
      w.second === 0
    );
  });
  return atMidnight.length > 0 ? Math.min(...atMidnight) : Math.max(...candidates);
}

/** 日付（YYYY-MM-DD）の翌日 */
export function nextDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

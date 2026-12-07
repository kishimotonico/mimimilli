// チップのポップオーバー・条件のモーダルの「最近使った値」。欄ごとに5つまで、新しい順、同じ値は1つ。
// DB には置かず、この端末のブラウザだけに持つ。壊れた値は欄のスキーマ（shared）で弾く。
import { QUERY_FIELDS, type LibraryQuery } from "@mimimilli/shared";

export const RECENT_VALUES_STORAGE_KEY = "mimimilli:libraryRecentValues";
export const MAX_RECENT_VALUES = 5;

/** 最近使った値を持つ欄。日数・範囲の数や日付の入力を持つ欄だけ */
export const RECENT_FIELDS = ["added", "lastPlayed", "duration"] as const;
export type RecentField = (typeof RECENT_FIELDS)[number];

export type RecentValue<K extends RecentField> = NonNullable<LibraryQuery[K]>;

type Stored = { [K in RecentField]: unknown[] };

/** 記録できる値か。数の入力（日数・長さ）と日付の範囲だけで、年・あり・なしは持たない */
export function isRecordable<K extends RecentField>(field: K, value: RecentValue<K>): boolean {
  if (field === "duration") return true;
  const kind = (value as { kind: string }).kind;
  return kind === "within" || kind === "before" || kind === "range";
}

function readAll(storage: Pick<Storage, "getItem">): Stored {
  const empty: Stored = { added: [], lastPlayed: [], duration: [] };
  try {
    const raw = storage.getItem(RECENT_VALUES_STORAGE_KEY);
    const parsed: unknown = raw === null ? null : JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return empty;
    for (const field of RECENT_FIELDS) {
      const list = (parsed as Record<string, unknown>)[field];
      if (!Array.isArray(list)) continue;
      empty[field] = list
        .flatMap((item): unknown[] => {
          const result = QUERY_FIELDS[field].schema.safeParse(item);
          return result.success && result.data !== null ? [result.data] : [];
        })
        .slice(0, MAX_RECENT_VALUES);
    }
    return empty;
  } catch {
    return empty;
  }
}

/** 壊れた値・無い値・ストレージが使えないときは空 */
export function readRecentValues<K extends RecentField>(
  field: K,
  storage: Pick<Storage, "getItem"> = localStorage,
): RecentValue<K>[] {
  return readAll(storage)[field] as RecentValue<K>[];
}

/** 先頭に足す。同じ値は前から外し、5つを超えた分は落とす。保存できなくても画面の動作は変えない */
export function recordRecentValue<K extends RecentField>(
  field: K,
  value: RecentValue<K>,
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
): void {
  if (!isRecordable(field, value)) return;
  try {
    const all = readAll(storage);
    const key = JSON.stringify(value);
    all[field] = [value, ...all[field].filter((item) => JSON.stringify(item) !== key)].slice(
      0,
      MAX_RECENT_VALUES,
    );
    storage.setItem(RECENT_VALUES_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // 保存できなくても、画面の動作は変えない
  }
}

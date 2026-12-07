import { describe, expect, it } from "vitest";
import {
  MAX_RECENT_VALUES,
  RECENT_VALUES_STORAGE_KEY,
  readRecentValues,
  recordRecentValue,
} from "../../src/entities/library/recentValues";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
}

describe("最近使った値", () => {
  it("欄ごとに新しい順で持ち、同じ値は1つにまとめて先頭へ。5つを超えた分は落とす", () => {
    const storage = memoryStorage();
    for (let days = 1; days <= 7; days++)
      recordRecentValue("added", { kind: "within", days }, storage);
    recordRecentValue("added", { kind: "within", days: 5 }, storage);

    expect(
      readRecentValues("added", storage).map((value) => (value as { days: number }).days),
    ).toEqual([5, 7, 6, 4, 3]);
    expect(readRecentValues("added", storage)).toHaveLength(MAX_RECENT_VALUES);
    expect(readRecentValues("lastPlayed", storage)).toEqual([]);
  });

  it("再読み込みしても残る（同じストレージから読める）。長さも持つ", () => {
    const storage = memoryStorage();
    recordRecentValue("duration", { minMin: 10, maxMin: null }, storage);

    expect(readRecentValues("duration", memoryStorage(storage.data))).toEqual([
      { minMin: 10, maxMin: null },
    ]);
  });

  it("年・あり・なしは記録しない（数の入力と日付の範囲だけ）", () => {
    const storage = memoryStorage();
    recordRecentValue("added", { kind: "year", year: "2024" }, storage);
    recordRecentValue("lastPlayed", { kind: "missing" }, storage);
    recordRecentValue(
      "lastPlayed",
      { kind: "range", from: "2026-12-01" as never, to: null },
      storage,
    );

    expect(readRecentValues("added", storage)).toEqual([]);
    expect(readRecentValues("lastPlayed", storage)).toEqual([
      { kind: "range", from: "2026-12-01", to: null },
    ]);
  });

  it("壊れた値は shared の欄のスキーマで弾く。JSON が壊れていれば空", () => {
    const broken = memoryStorage({
      [RECENT_VALUES_STORAGE_KEY]: JSON.stringify({
        added: [{ kind: "within", days: 0 }, { kind: "within", days: 7 }, "x"],
        duration: [{ minMin: 40, maxMin: 3 }],
      }),
    });
    expect(readRecentValues("added", broken)).toEqual([{ kind: "within", days: 7 }]);

    expect(readRecentValues("added", memoryStorage({ [RECENT_VALUES_STORAGE_KEY]: "{" }))).toEqual(
      [],
    );
  });
});

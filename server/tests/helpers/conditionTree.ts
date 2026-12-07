import {
  normalizeTagPath,
  parseIsoDate,
  type Condition,
  type IsoDate,
  type TagPath,
} from "@mimimilli/shared";

export const tag = (name: string): Condition => ({ type: "tag", tag: name });
export const and = (...children: Condition[]): Condition => ({ type: "and", children });
export const or = (...children: Condition[]): Condition => ({ type: "or", children });
export const not = (child: Condition): Condition => ({ type: "not", child });

/** 正規形のパスから tagUnder を作る。正規形でなければ例外 */
export const under = (path: string): Condition => {
  const normalized = normalizeTagPath(path);
  if (normalized === null || normalized !== path) {
    throw new Error(`テストのパスが正規形ではありません: ${JSON.stringify(path)}`);
  }
  return { type: "tagUnder", path: normalized };
};

/** 検証前の入力を再現する。正規化の前後を比べるテスト専用 */
export const underRaw = (path: string): Condition => ({ type: "tagUnder", path: path as TagPath });

/** 日付の範囲。実在しない日付は例外 */
export const dateRange = (
  type: "addedRange" | "playedRange",
  range: { from?: string; to?: string },
): Condition => {
  const parse = (value: string | undefined): IsoDate | undefined => {
    if (value === undefined) return undefined;
    const date = parseIsoDate(value);
    if (date === null) throw new Error(`テストの日付が不正です: ${value}`);
    return date;
  };
  const from = parse(range.from);
  const to = parse(range.to);
  return { type, ...(from ? { from } : {}), ...(to ? { to } : {}) };
};

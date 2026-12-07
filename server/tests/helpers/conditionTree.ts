import { normalizeTagPath, type Condition, type TagPath } from "@mimimilli/shared";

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

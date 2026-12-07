// 検索条件の extra（画面の「条件式」）の検証と、木の正規化。
// 検証は受け取った生の木（正規化の前）の深さ・述語・節を再帰に入る前に数えて弾き、通った木だけを述語ごとに検証する。
// and・or の子の上限は、欄へ寄せたあとに残る木に当てる（libraryQuery.ts の absorbExtra）。
import { z } from "zod";
import {
  conditionKey,
  isEmptyCondition,
  MAX_CONDITION_CHILDREN,
  type Condition,
} from "./condition.ts";
import { predicateSchema } from "./predicateParts.ts";
import { normalizeTag } from "./tagNormalize.ts";

/** extra の根の節を1段目として数える深さ（and・or・not が1段、述語は数えない） */
export const MAX_EXTRA_DEPTH = 6;
export const MAX_EXTRA_PREDICATES = 200;
/** 節（and・or・not・述語）の合計 */
export const MAX_EXTRA_NODES = 400;
/** 長さの秒の上限（6000 分） */
export const MAX_EXTRA_DURATION_SEC = 360000;

const GROUP_TYPES = new Set(["and", "or", "not"]);

/** 生の木の数え上げ。違反の説明を返す（なければ null）。再帰せず、上限を超えた時点で打ち切る */
export function extraViolation(raw: unknown): string | null {
  const stack: Array<{ node: unknown; depth: number; root: boolean }> = [
    { node: raw, depth: 1, root: true },
  ];
  let nodes = 0;
  let predicates = 0;
  for (let item = stack.pop(); item !== undefined; item = stack.pop()) {
    const { node, depth, root } = item;
    nodes++;
    if (nodes > MAX_EXTRA_NODES) return `条件式は${MAX_EXTRA_NODES}個までです`;
    const type = (node as { type?: unknown } | null)?.type;
    if (typeof type !== "string" || !GROUP_TYPES.has(type)) {
      predicates++;
      if (predicates > MAX_EXTRA_PREDICATES) {
        return `条件式の述語は${MAX_EXTRA_PREDICATES}個までです`;
      }
      continue;
    }
    if (depth > MAX_EXTRA_DEPTH) return `条件式の入れ子は${MAX_EXTRA_DEPTH}段までです`;
    const { children, child } = node as { children?: unknown; child?: unknown };
    if (type === "not") {
      stack.push({ node: child, depth: depth + 1, root: false });
      continue;
    }
    if (!Array.isArray(children)) continue;
    if (children.length === 0 && !(type === "and" && root)) {
      return "子の無い and・or は使えません";
    }
    // 積む前に数える。積んだ節は必ず数えられるので、巨大な and の子を全部積んでから弾くことはしない
    if (nodes + stack.length + children.length > MAX_EXTRA_NODES) {
      return `条件式は${MAX_EXTRA_NODES}個までです`;
    }
    for (const c of children) stack.push({ node: c, depth: depth + 1, root: false });
  }
  return null;
}

const extraPredicate = predicateSchema({ maxDurationSec: MAX_EXTRA_DURATION_SEC });

const extraTreeSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.strictObject({ type: z.literal("and"), children: z.array(extraTreeSchema) }),
    z.strictObject({ type: z.literal("or"), children: z.array(extraTreeSchema) }),
    z.strictObject({ type: z.literal("not"), child: extraTreeSchema }),
    extraPredicate,
  ]),
);

/** extra の検証。根の空の and は null（extra なし） */
export const extraSchema: z.ZodType<Condition | null, unknown> = z
  .unknown()
  .superRefine((raw, ctx) => {
    const violation = extraViolation(raw);
    if (violation !== null) ctx.addIssue({ code: "custom", message: violation });
  })
  .pipe(extraTreeSchema)
  .transform((tree) => (isEmptyCondition(tree) ? null : normalizeTree(tree)))
  .nullable()
  .transform((tree) => tree ?? null) as z.ZodType<Condition | null, unknown>;

/** 述語の値を正規形にする。正規化できない値は呼び出し側の誤りとして例外 */
function normalizePredicate(predicate: Condition): Condition {
  const parsed = extraPredicate.parse(predicate);
  if (parsed.type !== "tag") return parsed;
  return { type: "tag", tag: normalizeTag(parsed.tag) ?? parsed.tag };
}

/**
 * 木を正規形にする。下から上へ1回なめ、各節で子を正規化し終えてから、
 * not(not(x)) → x、同じ種類の子を平らにする → 構造が同じ兄弟の後ろを落とす → 子が1つならその子、の順に当てる
 */
export function normalizeTree(node: Condition): Condition {
  switch (node.type) {
    case "not": {
      const child = normalizeTree(node.child);
      return child.type === "not" ? child.child : { type: "not", child };
    }
    case "and":
    case "or": {
      const type = node.type;
      const children: Condition[] = [];
      const seen = new Set<string>();
      for (const child of node.children.map(normalizeTree)) {
        for (const item of child.type === type ? child.children : [child]) {
          const key = conditionKey(item);
          if (seen.has(key)) continue;
          seen.add(key);
          children.push(item);
        }
      }
      return children.length === 1 ? children[0]! : { type, children };
    }
    default:
      return normalizePredicate(node);
  }
}

/** 木のどこかの and・or が、子の上限を超えているか（正規化のあとで確かめる） */
export function exceedsChildLimit(node: Condition): boolean {
  switch (node.type) {
    case "not":
      return exceedsChildLimit(node.child);
    case "and":
    case "or":
      return node.children.length > MAX_CONDITION_CHILDREN || node.children.some(exceedsChildLimit);
    default:
      return false;
  }
}

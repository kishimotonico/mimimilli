import { z } from "zod";
import type { Db } from "./db.ts";
import { chunk, inClausePlaceholders, SQLITE_IN_CHUNK_SIZE } from "./workQuerySql.ts";

const tagRowsSchema = z.array(z.object({ workId: z.string(), name: z.unknown() }));

/**
 * `workId`・`name` の行を、並びを保って作品ごとのタグ名にまとめる。
 * 名前の型は検証しない。壊れた名前は作品の行スキーマ（normalizedTagArraySchema）が作品単位で隔離する
 */
export function groupTagNamesByWork(rows: unknown): Map<string, unknown[]> {
  const map = new Map<string, unknown[]>();
  for (const row of tagRowsSchema.parse(rows)) {
    const list = map.get(row.workId);
    if (list) list.push(row.name);
    else map.set(row.workId, [row.name]);
  }
  return map;
}

/** 作品ごとのタグ名（付けた順）。workIds を省くと全作品 */
export function tagNamesByWork(db: Db, workIds?: readonly string[]): Map<string, unknown[]> {
  const baseSql = `
    SELECT work_tags.work_id AS workId, tags.name AS name
    FROM main.work_tags AS work_tags
    INNER JOIN main.tags AS tags ON tags.id = work_tags.tag_id
  `;
  const orderSql = "ORDER BY work_tags.work_id, work_tags.position, tags.id";
  return groupTagNamesByWork(
    workIds === undefined
      ? db.sqlite.query(`${baseSql} ${orderSql}`).all()
      : chunk([...workIds], SQLITE_IN_CHUNK_SIZE).flatMap((idsChunk) =>
          db.sqlite
            .query(
              `${baseSql} WHERE work_tags.work_id IN (${inClausePlaceholders(idsChunk.length)}) ${orderSql}`,
            )
            .all(...idsChunk),
        ),
  );
}

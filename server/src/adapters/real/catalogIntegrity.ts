import { withNormalizeTagBatchCache } from "@mimimilli/shared";
import { z } from "zod";
import type { Db } from "./db.ts";
import { chunk, inClausePlaceholders, SQLITE_IN_CHUNK_SIZE } from "./workQuerySql.ts";
import { selectList, WORK_ROW_COLUMNS } from "./workRowColumns.ts";
import { workRowIntegrityError, workRowIdOf } from "./workRowMapping.ts";
import { tagNamesByWork } from "./workTagQueries.ts";

const INTEGRITY_ROW_SELECT = `
  SELECT ${selectList(WORK_ROW_COLUMNS)}, works.integrity_error AS integrityError
  FROM main.works AS works
  INNER JOIN user.work_states AS work_states ON work_states.work_id = works.id
  LEFT JOIN main.work_dlsite AS work_dlsite ON work_dlsite.work_id = works.id`;

const storedIntegritySchema = z.object({ integrityError: z.string().nullable() });

/**
 * 作品の保存値（works 行・tags・work_dlsite・work_states の列）が読めるかを検証し、works.integrity_error に書く。
 * ids を省くと全作品。投影・スキャン世代・DLsite 状態・総時間を書くトランザクションの中で呼ぶ
 */
export function refreshIntegrity(db: Db, ids?: readonly string[]): void {
  if (ids !== undefined && ids.length === 0) return;
  const rows =
    ids === undefined
      ? db.sqlite.query(INTEGRITY_ROW_SELECT).all()
      : chunk([...ids], SQLITE_IN_CHUNK_SIZE).flatMap((idsChunk) =>
          db.sqlite
            .query(
              `${INTEGRITY_ROW_SELECT} WHERE works.id IN (${inClausePlaceholders(idsChunk.length)})`,
            )
            .all(...idsChunk),
        );
  const tagsByWork = tagNamesByWork(db, ids);
  const update = db.sqlite.query("UPDATE main.works SET integrity_error = ? WHERE id = ?");
  withNormalizeTagBatchCache(() => {
    for (const raw of rows) {
      const id = workRowIdOf(raw);
      const error = workRowIntegrityError(raw, tagsByWork.get(id) ?? []);
      const stored = storedIntegritySchema.parse(raw).integrityError;
      if (error !== stored) update.run(error, id);
    }
  });
}

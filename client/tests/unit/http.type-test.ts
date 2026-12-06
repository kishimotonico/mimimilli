// 204 を許す取得（getParsedOrNull）だけが null を含む型を返すことをコンパイル時に確認する。実行はしない（tsc の型検査のみ）。
import { expectTypeOf } from "vitest";
import { z } from "zod";
import {
  deleteParsed,
  getParsed,
  getParsedOrNull,
  patchParsed,
  postParsed,
  putParsed,
} from "../../src/shared/api/http";

const schema = z.object({ ok: z.boolean() });

expectTypeOf(getParsed(schema, "/x")).toEqualTypeOf<Promise<{ ok: boolean }>>();
expectTypeOf(getParsedOrNull(schema, "/x")).toEqualTypeOf<Promise<{ ok: boolean } | null>>();
expectTypeOf(postParsed(schema, "/x")).toEqualTypeOf<Promise<{ ok: boolean }>>();
expectTypeOf(putParsed(schema, "/x", {})).toEqualTypeOf<Promise<{ ok: boolean }>>();
expectTypeOf(patchParsed(schema, "/x", {})).toEqualTypeOf<Promise<{ ok: boolean }>>();
expectTypeOf(deleteParsed(schema, "/x")).toEqualTypeOf<Promise<{ ok: boolean }>>();

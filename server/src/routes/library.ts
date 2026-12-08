// /library 以下（ADR-0049「API と URL」）。検索条件を本文で受ける作品一覧・作品ID・値一覧。
//   POST /library/works      作品一覧（limit: 0 は件数だけ。scanRecord でスキャン記録の作品に絞れる）
//   POST /library/work-ids   作品一覧と同じ条件・並びの作品ID（ページングなし）
//   POST /library/groups     値一覧（groupBy が tag のときはパスごとの作品数も）
//   GET  /library/lookup     パレットの候補（タグ・作品・パターン）。検索条件とは切り離している
// 木を作るのは shared の queryToCondition の1か所で、ここは検証済みの値を渡すだけ（ADR-0008）。
import { Hono } from "hono";
import {
  libraryGroupsRequestSchema,
  libraryLookupQuerySchema,
  libraryWorkIdsRequestSchema,
  libraryWorksRequestSchema,
  queryToCondition,
  WORKS_DEFAULT_PAGE_SIZE,
  type LibraryGroupsResponse,
} from "@mimimilli/shared";
import type { DataAdapter } from "../adapter/index.ts";
import { invalidRequest } from "../lib/httpError.ts";
import { readJsonBody } from "../lib/jsonBody.ts";
import type { ScanRecordStore } from "../scanRecord.ts";
import { createEvalContext } from "../lib/evalContext.ts";
import { writeInvalidMessage } from "./smartFolders.ts";

export function libraryRoute(
  adapter: DataAdapter,
  scanRecord: ScanRecordStore,
  timeZone: string,
): Hono {
  const app = new Hono();

  app.post("/library/works", async (c) => {
    const request = await readJsonBody(
      c,
      libraryWorksRequestSchema,
      writeInvalidMessage("作品一覧の要求が不正です"),
    );
    const { scanRecord: recordKind, scanChange } = request;
    if (scanChange !== undefined && recordKind !== "updated") {
      invalidRequest("scanChange は scanRecord=updated のときだけ指定できます");
    }
    const ids = recordKind ? scanRecord.workIds(recordKind, scanChange) : undefined;
    return c.json(
      await adapter.queryWorks(
        {
          condition: queryToCondition(request.query, request.group),
          ...(ids ? { ids } : {}),
          sort: request.sort,
          seed: request.seed,
          page: request.page ?? 1,
          limit: request.limit ?? WORKS_DEFAULT_PAGE_SIZE,
        },
        createEvalContext(timeZone),
      ),
    );
  });

  app.post("/library/work-ids", async (c) => {
    const request = await readJsonBody(
      c,
      libraryWorkIdsRequestSchema,
      writeInvalidMessage("作品IDの要求が不正です"),
    );
    return c.json(
      await adapter.listWorkIds(
        {
          condition: queryToCondition(request.query, request.group),
          sort: request.sort,
          seed: request.seed,
        },
        createEvalContext(timeZone),
      ),
    );
  });

  app.post("/library/groups", async (c) => {
    const request = await readJsonBody(
      c,
      libraryGroupsRequestSchema,
      writeInvalidMessage("値一覧の要求が不正です"),
    );
    const query = {
      condition: queryToCondition(request.query, request.group),
      groupBy: request.groupBy,
      groupSort: request.groupSort,
    };
    const ctx = createEvalContext(timeZone);
    const response: LibraryGroupsResponse = {
      items: await adapter.groupWorks(query, ctx),
      paths: request.groupBy.kind === "tag" ? await adapter.groupPathCounts(query, ctx) : null,
    };
    return c.json(response);
  });

  app.get("/library/lookup", async (c) => {
    const parsed = libraryLookupQuerySchema.safeParse({ q: c.req.query("q") });
    if (!parsed.success) invalidRequest("lookup の q は1〜100文字で指定してください");
    return c.json(await adapter.lookupLibrary(parsed.data.q));
  });

  return app;
}

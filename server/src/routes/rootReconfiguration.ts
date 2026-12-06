// GET/POST /root-reconfiguration（ADR-0029）
import { Hono } from "hono";
import { rootReconfigurationStartRequestSchema } from "@mimimilli/shared";
import { readJsonBody } from "../lib/jsonBody.ts";
import type { RootReconfigurationWorkflow } from "../rootReconfiguration.ts";

export function rootReconfigurationRoute(workflow: RootReconfigurationWorkflow): Hono {
  const app = new Hono();

  app.get("/root-reconfiguration", async (c) => c.json(await workflow.getState()));

  app.post("/root-reconfiguration", async (c) => {
    const data = await readJsonBody(
      c,
      rootReconfigurationStartRequestSchema,
      (error) => `ルートフォルダーの指定が不正です: ${error.issues[0]?.message ?? ""}`,
    );
    return c.json(await workflow.start(data.rootFolder), 202);
  });

  return app;
}

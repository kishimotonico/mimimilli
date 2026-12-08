// real: kind ごとのメディア解決境界（登録済み音声・未登録音声・パストラバーサル）。
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { WorksPage } from "@mimimilli/shared";
import { createApp, type App } from "./helpers/testApp.ts";
import { createTestRealAdapter } from "./helpers/realAdapter.ts";
import { scanAndRegisterCandidates } from "./helpers/scanLibrary.ts";
import { makeSampleLibrary } from "./helpers/sampleLibrary.ts";
import { configureRoot } from "./helpers/rootFolder.ts";
import { worksPost } from "./helpers/libraryApi.ts";

const REGISTERED_AUDIO = "mp3/01_intro.wav";
const UNREGISTERED_AUDIO = "cover.jpg";
const TRAVERSAL_PATHS = [
  "..%2Fsecret.txt",
  "..%2F..%2F..%2Fetc%2Fpasswd",
  "mp3%2F..%2F..%2Fsecret.txt",
];

async function setup(): Promise<{ app: App; workId: string }> {
  const lib = makeSampleLibrary();
  writeFileSync(join(lib.root, "secret.txt"), "library-secret");
  const adapter = lib.own(createTestRealAdapter({ database: { kind: "memory" } }));
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, lib.root);
  await scanAndRegisterCandidates(adapter);
  const works = (await (
    await app.request(...worksPost({ sort: "added-desc" }))
  ).json()) as WorksPage;
  const workId = works.items.find((entry) => entry.title.includes("RJ900001"))!.id;
  return { app, workId };
}

test("real: 登録済み音声は audio 経路で配信できる", async () => {
  const { app, workId } = await setup();
  const res = await app.request(`/api/media/audio/${workId}/${REGISTERED_AUDIO}`);
  assert.equal(res.status, 200);
});

test("real: 未登録の既存ファイルは audio 経路で 404", async () => {
  const { app, workId } = await setup();
  const res = await app.request(`/api/media/audio/${workId}/${UNREGISTERED_AUDIO}`);
  assert.equal(res.status, 404);
});

test("real: audio 経路のパストラバーサルは 404", async () => {
  const { app, workId } = await setup();
  for (const rel of TRAVERSAL_PATHS) {
    const res = await app.request(`/api/media/audio/${workId}/${rel}`);
    assert.equal(res.status, 404, `should block audio: ${rel}`);
  }
});

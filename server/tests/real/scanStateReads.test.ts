// 単作品の投影・1件の参照・候補の一括登録は、全作品のスキャン状態を読まない。読むのはフルスキャンだけ。
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { spyOn } from "bun:test";
import { WorkQueryRepository } from "../../src/adapters/real/workQueryRepository.ts";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { configureRoot } from "../helpers/rootFolder.ts";
import { REGISTER_ALL, registerCandidates, runScan } from "../helpers/scanLibrary.ts";
import { writeWav } from "../helpers/sampleLibrary.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";

const FOLDERS = ["候補A", "候補B", "候補C"];

async function setup() {
  const directory = makeTestDirectory("scan-state-reads");
  const root = join(directory.path, "lib");
  for (const name of FOLDERS) {
    mkdirSync(join(root, name), { recursive: true });
    writeWav(join(root, name, "track.wav"), 1);
  }
  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, root);
  return { adapter };
}

test("候補の一括登録とタイトル編集は、全作品のスキャン状態を読まない", async (t) => {
  const { adapter } = await setup();
  await runScan(adapter);
  const spy = spyOn(WorkQueryRepository.prototype, "getAllScanWorkStates");
  const byIds = spyOn(WorkQueryRepository.prototype, "getScanWorkStates");
  t.after(() => {
    spy.mockRestore();
    byIds.mockRestore();
  });

  const result = await registerCandidates(adapter, FOLDERS, REGISTER_ALL);
  assert.equal(result.registered.length, FOLDERS.length);
  const workId = result.registered[0]!.workId!;
  const source = await adapter.getWorkEditSnapshot(workId);
  assert.ok(source);
  await adapter.patchWorkSource(workId, {
    sourceRevision: source.sourceRevision,
    title: "改題",
  });

  assert.equal(spy.mock.calls.length, 0);
  assert.ok(byIds.mock.calls.length > 0);
  for (const [ids] of byIds.mock.calls) assert.equal(ids.length, 1);
});

test("フルスキャンは全作品のスキャン状態を1回読む", async (t) => {
  const { adapter } = await setup();
  const spy = spyOn(WorkQueryRepository.prototype, "getAllScanWorkStates");
  t.after(() => spy.mockRestore());

  await runScan(adapter, { full: true });

  assert.equal(spy.mock.calls.length, 1);
});

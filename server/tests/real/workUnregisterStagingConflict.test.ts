// 登録解除の退避の失敗（矛盾・ファイル操作の失敗）は、1件なら 409 conflict、一括なら failedIds になり、500 にならない。
import { NO_DLSITE } from "../helpers/scanLibrary.ts";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { spyOn } from "bun:test";
import { UserWorkStateRepository } from "../../src/adapters/real/userWorkStateRepository.ts";
import { workspacePath } from "@mimimilli/shared";
import { createApp } from "../helpers/testApp.ts";
import { metaStagingPath } from "../../src/adapters/real/metaStaging.ts";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { writeWav } from "../helpers/sampleLibrary.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";
import { configureRoot } from "../helpers/rootFolder.ts";
import { folderMetaPath } from "../helpers/workTestUtils.ts";

const skipChmod =
  (process.platform === "win32" && "Windows の chmod はフォルダーを書込不可にしない") ||
  (process.getuid?.() === 0 && "root は書込不可のフォルダーにも書ける");

async function setup(name: string) {
  const directory = makeTestDirectory(name);
  const root = join(directory.path, "lib");
  const folder = join(root, "RJ900040_unregister_conflict");
  mkdirSync(folder, { recursive: true });
  writeWav(join(folder, "track.wav"), 2);
  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, root);
  const created = await app.request("/api/works", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: workspacePath(folder.slice(root.length + 1)),
      title: "退避の失敗テスト",
      ...NO_DLSITE,
    }),
  });
  assert.equal(created.status, 201);
  const workId = (await created.json()).snapshot.id as string;
  return { app, adapter, folder, workId };
}

async function unregisterBulk(app: ReturnType<typeof createApp>, workId: string) {
  const res = await app.request("/api/works/bulk/unregister", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids: [workId] }),
  });
  assert.equal(res.status, 200);
  return (await res.json()) as { deletedIds: string[]; failedIds: string[] };
}

test("正本と退避が同時にあると、単体は 409、一括は failedIds で、作品は残る", async () => {
  const { app, adapter, folder, workId } = await setup("unregister-staging-coexist");
  const metaPath = folderMetaPath(folder);
  writeFileSync(metaStagingPath(metaPath), readFileSync(metaPath, "utf-8"));

  const single = await app.request(`/api/works/${workId}`, { method: "DELETE" });
  assert.equal(single.status, 409);
  const body = await single.json();
  assert.equal(body.error.code, "conflict");
  assert.ok(!body.error.message.includes(folder), "応答に絶対パスを含めない");
  assert.deepEqual(await unregisterBulk(app, workId), { deletedIds: [], failedIds: [workId] });
  assert.ok(await adapter.getWork(workId));
});

test(
  "DB の削除が確定した後に退避メタを消せなくても、登録解除は成功し、メタは正本に戻らない",
  {
    skip: skipChmod,
  },
  async (t) => {
    const { app, adapter, folder, workId } = await setup("unregister-staging-unlink-fails");
    const metaPath = folderMetaPath(folder);
    const stagedPath = metaStagingPath(metaPath);
    renameSync(metaPath, stagedPath);
    chmodSync(folder, 0o555);
    t.after(() => chmodSync(folder, 0o755));

    const res = await app.request(`/api/works/${workId}`, { method: "DELETE" });

    assert.equal(res.status, 204);
    assert.equal(await adapter.getWork(workId), null);
    assert.ok(!existsSync(metaPath));
    assert.ok(existsSync(stagedPath));
  },
);

test("登録解除の途中の DB エラーで、復元にも失敗しても、応答は元のエラー（500）で 409 にならない", async (t) => {
  const { app, folder, workId } = await setup("unregister-restore-also-fails");
  const metaPath = folderMetaPath(folder);
  const spy = spyOn(UserWorkStateRepository.prototype, "deleteWorkUserState").mockImplementation(
    () => {
      // 復元先に別のファイルを置き、復元を失敗させる
      writeFileSync(metaPath, "{}");
      throw new Error("user DB が書けません");
    },
  );
  t.after(() => spy.mockRestore());

  const res = await app.request(`/api/works/${workId}`, { method: "DELETE" });

  assert.equal(res.status, 500);
  assert.equal((await res.json()).error.code, "internal");
});

test(
  "メタの退避でファイル操作が失敗すると、単体は 409、一括は failedIds で、作品は残る",
  {
    skip: skipChmod,
  },
  async (t) => {
    const { app, adapter, folder, workId } = await setup("unregister-staging-eacces");
    chmodSync(folder, 0o555);
    t.after(() => chmodSync(folder, 0o755));

    const single = await app.request(`/api/works/${workId}`, { method: "DELETE" });
    assert.equal(single.status, 409);
    assert.equal((await single.json()).error.code, "conflict");
    assert.deepEqual(await unregisterBulk(app, workId), { deletedIds: [], failedIds: [workId] });
    assert.ok(existsSync(folderMetaPath(folder)));
    assert.ok(await adapter.getWork(workId));
  },
);

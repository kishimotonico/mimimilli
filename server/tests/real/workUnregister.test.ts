import { NO_DLSITE, runScan } from "../helpers/scanLibrary.ts";
// 作品登録解除 API（DELETE /works/:id）の結合テスト。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { test } from "node:test";
import { META_FILE_NAME, workspacePath, type FsListing, type Work } from "@mimimilli/shared";
import { createApp } from "../helpers/testApp.ts";
import { openDb } from "../../src/adapters/real/db.ts";
import { unregisterWork } from "../../src/adapters/real/workRegister.ts";
import { metaStagingPath } from "../../src/adapters/real/metaStaging.ts";
import { workStates } from "../../src/adapters/real/userSchema.ts";
import { createWorkRepos, folderMetaPath } from "../helpers/workTestUtils.ts";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { writeWav } from "../helpers/sampleLibrary.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";
import { configureRoot } from "../helpers/rootFolder.ts";
import { nextRecordedAt } from "../helpers/recordedAt.ts";
import { worksPost } from "../helpers/libraryApi.ts";

const skipOnWindows =
  process.platform === "win32" && "Windows の chmod はフォルダーを書込不可にしない";

interface FileSnapshot {
  path: string;
  size: number;
  hash: string;
}

function snapshotFiles(root: string, excludeMeta = false): FileSnapshot[] {
  const out: FileSnapshot[] = [];
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop()!;
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (excludeMeta && (name === META_FILE_NAME || name.endsWith(".mimimilli.json"))) continue;
      const stat = statSync(full);
      if (stat.isDirectory()) {
        stack.push(full);
      } else {
        const body = readFileSync(full);
        out.push({
          path: full,
          size: stat.size,
          hash: createHash("sha256").update(body).digest("hex"),
        });
      }
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

function workspace(root: string, absolutePath: string) {
  return workspacePath(absolutePath.slice(root.length + 1));
}

async function setupRegisteredWork() {
  const directory = makeTestDirectory("work-unregister");
  const root = join(directory.path, "lib");
  const folder = join(root, "RJ900020_unregister");
  mkdirSync(folder, { recursive: true });
  writeWav(join(folder, "track.wav"), 2);
  writeFileSync(join(folder, "readme.txt"), "notes");

  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, root);

  const createRes = await app.request("/api/works", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: workspace(root, folder), title: "解除テスト作品", ...NO_DLSITE }),
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  const detailRes = await app.request(`/api/works/${created.snapshot.id}`);
  assert.equal(detailRes.status, 200);
  const work = (await detailRes.json()) as Work;

  const patchRes = await app.request(`/api/works/${work.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tags: ["ジャンル/テスト", "サークル/解除用"],
      sourceRevision: (await (await app.request(`/api/works/${work.id}/source`)).json())
        .sourceRevision,
    }),
  });
  assert.equal(patchRes.status, 200);

  const lastPlayedRes = await app.request(`/api/works/${work.id}/last-played`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ at: nextRecordedAt() }),
  });
  assert.equal(lastPlayedRes.status, 200);

  const beforeDelete = (await (await app.request(`/api/works/${work.id}`)).json()) as Work;
  assert.deepEqual(beforeDelete.tags, ["ジャンル/テスト", "サークル/解除用"]);
  assert.ok(beforeDelete.lastPlayedAt);

  return { app, root, folder, work };
}

test("DELETE /works/:id: メタファイルとDB上の作品データ（履歴・タグ含む）を削除する", async () => {
  const { app, folder, work } = await setupRegisteredWork();
  assert.ok(existsSync(folderMetaPath(folder)));

  const before = snapshotFiles(folder, true);
  const res = await app.request(`/api/works/${work.id}`, { method: "DELETE" });
  assert.equal(res.status, 204);
  assert.ok(!existsSync(folderMetaPath(folder)));

  const gone = await app.request(`/api/works/${work.id}`);
  assert.equal(gone.status, 404);

  const listRes = await app.request(...worksPost({ sort: "added-desc" }));
  assert.equal(listRes.status, 200);
  const listBody = await listRes.json();
  assert.ok(!listBody.items.some((item: { id: string }) => item.id === work.id));

  const after = snapshotFiles(folder, true);
  assert.deepEqual(after, before);
});

test("DELETE /works/:id: 解除後はファイルモードで未登録フォルダーとして表示される", async () => {
  const { app, work } = await setupRegisteredWork();

  const beforeListing = (await (
    await app.request(`/api/fs?path=${encodeURIComponent("RJ900020_unregister")}`)
  ).json()) as FsListing;
  assert.equal(beforeListing.workId, work.id);

  const res = await app.request(`/api/works/${work.id}`, { method: "DELETE" });
  assert.equal(res.status, 204);

  const afterListing = (await (
    await app.request(`/api/fs?path=${encodeURIComponent("RJ900020_unregister")}`)
  ).json()) as FsListing;
  assert.equal(afterListing.workId, null);
  const dirEntry = afterListing.entries.find((e) => e.name === "track.wav");
  assert.equal(dirEntry?.workId, null);
});

test("DELETE /works/:id: 存在しない作品IDは 404", async () => {
  const directory = makeTestDirectory("work-unregister-missing");
  const root = join(directory.path, "lib");
  mkdirSync(root, { recursive: true });

  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, root);

  const res = await app.request("/api/works/00000000-0000-4000-8000-000000000000", {
    method: "DELETE",
  });
  assert.equal(res.status, 404);
});

test("DELETE /works/:id: 不正な作品IDは 404", async () => {
  const directory = makeTestDirectory("work-unregister-invalid");
  const root = join(directory.path, "lib");
  mkdirSync(root, { recursive: true });

  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, root);

  const res = await app.request("/api/works/not-a-valid-id", { method: "DELETE" });
  assert.equal(res.status, 404);
});

test("DELETE /works/:id: 解除前後で音声等の物理ファイルは変更されない", async () => {
  const { app, folder, work } = await setupRegisteredWork();
  const before = snapshotFiles(folder, true);

  const res = await app.request(`/api/works/${work.id}`, { method: "DELETE" });
  assert.equal(res.status, 204);

  const after = snapshotFiles(folder, true);
  assert.deepEqual(after, before);
  assert.ok(existsSync(join(folder, "track.wav")));
  assert.ok(existsSync(join(folder, "readme.txt")));
});

test("DELETE /works/:id: 解除後に同じフォルダーを再登録できる", async () => {
  const { app, root, folder, work } = await setupRegisteredWork();

  const delRes = await app.request(`/api/works/${work.id}`, { method: "DELETE" });
  assert.equal(delRes.status, 204);

  const previewRes = await app.request(
    `/api/works/register-preview?path=${encodeURIComponent(workspace(root, folder))}`,
  );
  assert.equal(previewRes.status, 200);
  const preview = await previewRes.json();
  assert.equal(preview.alreadyRegistered, false);

  const reRegRes = await app.request("/api/works", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: workspace(root, folder), title: "再登録作品", ...NO_DLSITE }),
  });
  assert.equal(reRegRes.status, 201);
  const reRegBody = await reRegRes.json();
  assert.equal(reRegBody.snapshot.title, "再登録作品");
  assert.equal(reRegBody.snapshot.physicalPath, folder);
  assert.ok(existsSync(folderMetaPath(folder)));
});

test(
  "DELETE /works/:id: メタ削除に失敗した場合はDB上の作品データを保持する",
  { skip: skipOnWindows },
  async () => {
    const { app, folder, work } = await setupRegisteredWork();
    const metaPath = folderMetaPath(folder);
    assert.ok(existsSync(metaPath));

    const { chmodSync } = await import("node:fs");
    chmodSync(folder, 0o555);

    const res = await app.request(`/api/works/${work.id}`, { method: "DELETE" });
    assert.notEqual(res.status, 204);

    const stillThere = await app.request(`/api/works/${work.id}`);
    assert.equal(stillThere.status, 200);
    const body = await stillThere.json();
    assert.equal(body.id, work.id);
    assert.ok(existsSync(metaPath));

    chmodSync(folder, 0o755);
  },
);

test("unregisterWork: DB削除失敗時に退避したメタ正本を復元する", async () => {
  const directory = makeTestDirectory("work-unregister-db-failure");
  const catalogPath = join(directory.path, "catalog.db");
  const userPath = join(directory.path, "user.db");
  const root = join(directory.path, "lib");
  const folder = join(root, "RJ900023_db_failure");
  mkdirSync(folder, { recursive: true });
  writeWav(join(folder, "track.wav"), 2);

  const adapter = directory.own(
    createTestRealAdapter({
      database: { kind: "files", catalogPath, userPath },
    }),
  );
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, root);

  const createRes = await app.request("/api/works", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: workspace(root, folder), title: "DB失敗テスト", ...NO_DLSITE }),
  });
  assert.equal(createRes.status, 201);
  const work = { id: (await createRes.json()).snapshot.id } as Work;
  const metaPath = folderMetaPath(folder);
  const metaBefore = readFileSync(metaPath, "utf-8");
  assert.ok(existsSync(metaPath));

  const db = openDb({ kind: "files", catalogPath, userPath });
  const { catalog, user } = createWorkRepos(db);
  catalog.deleteWorkCatalog = () => {
    throw new Error("simulated db delete failure");
  };

  assert.throws(
    () => unregisterWork(catalog, user, root, work.id),
    (error: Error) => error.message.includes("simulated db delete failure"),
  );
  db.close();

  assert.ok(existsSync(metaPath));
  assert.equal(readFileSync(metaPath, "utf-8"), metaBefore);
  assert.ok(!existsSync(join(folder, `.${META_FILE_NAME}.unregistering`)));

  const stillThere = await app.request(`/api/works/${work.id}`);
  assert.equal(stillThere.status, 200);
});

test("unregisterWork: catalog削除後のuser削除失敗時はメタを復元し起動時整合性検査を通す", async () => {
  const directory = makeTestDirectory("work-unregister-user-delete-failure");
  const catalogPath = join(directory.path, "catalog.db");
  const userPath = join(directory.path, "user.db");
  const root = join(directory.path, "lib");
  const folder = join(root, "RJ900025_user_failure");
  mkdirSync(folder, { recursive: true });
  writeWav(join(folder, "track.wav"), 2);

  const adapter = directory.own(
    createTestRealAdapter({
      database: { kind: "files", catalogPath, userPath },
    }),
  );
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, root);

  const createRes = await app.request("/api/works", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: workspace(root, folder),
      title: "user削除失敗テスト",
      ...NO_DLSITE,
    }),
  });
  assert.equal(createRes.status, 201);
  const work = { id: (await createRes.json()).snapshot.id } as Work;
  const metaPath = folderMetaPath(folder);
  const metaBefore = readFileSync(metaPath, "utf-8");
  const stagedPath = join(folder, `.${META_FILE_NAME}.unregistering`);

  const db = openDb({ kind: "files", catalogPath, userPath });
  const { catalog, user } = createWorkRepos(db);
  user.deleteWorkUserState = () => {
    throw new Error("simulated user delete failure");
  };

  assert.throws(
    () => unregisterWork(catalog, user, root, work.id),
    (error: Error) => error.message.includes("simulated user delete failure"),
  );

  assert.ok(existsSync(metaPath));
  assert.equal(readFileSync(metaPath, "utf-8"), metaBefore);
  assert.ok(!existsSync(stagedPath));

  const catalogRow = db.sqlite.query("SELECT id FROM works WHERE id = ?").get(work.id) as {
    id: string;
  } | null;
  assert.equal(catalogRow, null);

  const userRow = db.user.select().from(workStates).where(eq(workStates.workId, work.id)).get();
  assert.ok(userRow);

  const integrityViolation = db.sqlite
    .query(
      "SELECT works.id FROM works LEFT JOIN user.work_states ON work_states.work_id = works.id " +
        "WHERE work_states.work_id IS NULL LIMIT 1",
    )
    .get();
  assert.equal(integrityViolation, null);

  db.close();

  const reopened = openDb({ kind: "files", catalogPath, userPath });
  reopened.close();

  const gone = await app.request(`/api/works/${work.id}`);
  assert.equal(gone.status, 404);
});

test("unregisterWork: 退避済みメタのまま再実行するとDB削除後に実削除する", async () => {
  const directory = makeTestDirectory("work-unregister-staged-retry");
  const catalogPath = join(directory.path, "catalog.db");
  const userPath = join(directory.path, "user.db");
  const root = join(directory.path, "lib");
  const folder = join(root, "RJ900024_staged_retry");
  mkdirSync(folder, { recursive: true });
  writeWav(join(folder, "track.wav"), 2);

  const adapter = directory.own(
    createTestRealAdapter({
      database: { kind: "files", catalogPath, userPath },
    }),
  );
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, root);

  const createRes = await app.request("/api/works", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: workspace(root, folder),
      title: "退避再実行テスト",
      ...NO_DLSITE,
    }),
  });
  assert.equal(createRes.status, 201);
  const work = { id: (await createRes.json()).snapshot.id } as Work;
  const metaPath = folderMetaPath(folder);
  const stagedPath = join(folder, `.${META_FILE_NAME}.unregistering`);
  renameSync(metaPath, stagedPath);
  assert.ok(!existsSync(metaPath));
  assert.ok(existsSync(stagedPath));

  const db = openDb({ kind: "files", catalogPath, userPath });
  const { catalog, user } = createWorkRepos(db);
  assert.equal(unregisterWork(catalog, user, root, work.id), true);
  db.close();

  assert.ok(!existsSync(metaPath));
  assert.ok(!existsSync(stagedPath));
  const gone = await app.request(`/api/works/${work.id}`);
  assert.equal(gone.status, 404);
});

test("スキャン: 退避のみ残存（catalogあり）でメタ正本を復元し当該回で登録する", async () => {
  const directory = makeTestDirectory("work-unregister-staged-restore");
  const catalogPath = join(directory.path, "catalog.db");
  const userPath = join(directory.path, "user.db");
  const root = join(directory.path, "lib");
  const folder = join(root, "RJ900028_staged_restore");
  mkdirSync(folder, { recursive: true });
  writeWav(join(folder, "track.wav"), 2);

  const adapter = directory.own(
    createTestRealAdapter({
      database: { kind: "files", catalogPath, userPath },
    }),
  );
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, root);

  const createRes = await app.request("/api/works", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: workspace(root, folder), title: "退避復元テスト", ...NO_DLSITE }),
  });
  assert.equal(createRes.status, 201);
  const work = { id: (await createRes.json()).snapshot.id } as Work;

  const metaPath = folderMetaPath(folder);
  const stagedPath = metaStagingPath(metaPath);
  const metaBefore = readFileSync(metaPath, "utf-8");
  renameSync(metaPath, stagedPath);
  assert.ok(!existsSync(metaPath));
  assert.ok(existsSync(stagedPath));

  await runScan(adapter);

  assert.ok(existsSync(metaPath));
  assert.ok(!existsSync(stagedPath));
  assert.equal(readFileSync(metaPath, "utf-8"), metaBefore);

  const restored = await adapter.getWork(work.id);
  assert.ok(restored);
  assert.notEqual(restored.status, "missing");
});

test("スキャン: 退避のみ残存（catalogなし）で孤児退避ファイルを除去する", async () => {
  const directory = makeTestDirectory("work-unregister-staged-orphan");
  const catalogPath = join(directory.path, "catalog.db");
  const userPath = join(directory.path, "user.db");
  const root = join(directory.path, "lib");
  const folder = join(root, "RJ900026_staged_orphan");
  mkdirSync(folder, { recursive: true });
  writeWav(join(folder, "track.wav"), 2);

  const adapter = directory.own(
    createTestRealAdapter({
      database: { kind: "files", catalogPath, userPath },
    }),
  );
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, root);

  const createRes = await app.request("/api/works", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: workspace(root, folder), title: "孤児退避テスト", ...NO_DLSITE }),
  });
  assert.equal(createRes.status, 201);
  const work = { id: (await createRes.json()).snapshot.id } as Work;
  const metaPath = folderMetaPath(folder);
  const stagedPath = metaStagingPath(metaPath);
  renameSync(metaPath, stagedPath);

  const db = openDb({ kind: "files", catalogPath, userPath });
  const { catalog, user } = createWorkRepos(db);
  assert.equal(catalog.deleteWorkCatalog(work.id), true);
  user.deleteWorkUserState(work.id);
  db.close();

  await runScan(adapter);

  assert.ok(!existsSync(stagedPath));
});

test("スキャン: 正本と退避の併存では退避を削除し、その後の登録解除が成功する", async () => {
  const directory = makeTestDirectory("work-unregister-staged-coexist");
  const catalogPath = join(directory.path, "catalog.db");
  const userPath = join(directory.path, "user.db");
  const root = join(directory.path, "lib");
  const folder = join(root, "RJ900029_staged_coexist");
  mkdirSync(folder, { recursive: true });
  writeWav(join(folder, "track.wav"), 2);

  const adapter = directory.own(
    createTestRealAdapter({
      database: { kind: "files", catalogPath, userPath },
    }),
  );
  const app = createApp(adapter, { timeZone: "UTC" });
  await configureRoot(adapter, root);

  const createRes = await app.request("/api/works", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: workspace(root, folder), title: "併存退避テスト", ...NO_DLSITE }),
  });
  assert.equal(createRes.status, 201);
  const work = { id: (await createRes.json()).snapshot.id } as Work;

  const metaPath = folderMetaPath(folder);
  const stagedPath = metaStagingPath(metaPath);
  writeFileSync(stagedPath, readFileSync(metaPath, "utf-8"));
  assert.ok(existsSync(metaPath));
  assert.ok(existsSync(stagedPath));

  await runScan(adapter);

  assert.ok(existsSync(metaPath));
  assert.ok(!existsSync(stagedPath));

  const res = await app.request(`/api/works/${work.id}`, { method: "DELETE" });
  assert.equal(res.status, 204);
  assert.ok(!existsSync(metaPath));
});

test(
  "スキャン: 退避メタの回収でfs操作が失敗してもスキャンは完了する",
  { skip: skipOnWindows },
  async (t) => {
    const directory = makeTestDirectory("work-unregister-staged-fs-fail");
    const catalogPath = join(directory.path, "catalog.db");
    const userPath = join(directory.path, "user.db");
    const root = join(directory.path, "lib");
    const folder = join(root, "RJ900030_staged_fs_fail");
    mkdirSync(folder, { recursive: true });
    writeWav(join(folder, "track.wav"), 2);

    const adapter = directory.own(
      createTestRealAdapter({
        database: { kind: "files", catalogPath, userPath },
      }),
    );
    const app = createApp(adapter, { timeZone: "UTC" });
    await configureRoot(adapter, root);

    const createRes = await app.request("/api/works", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: workspace(root, folder),
        title: "回収fs失敗テスト",
        ...NO_DLSITE,
      }),
    });
    assert.equal(createRes.status, 201);
    const work = { id: (await createRes.json()).snapshot.id } as Work;

    const metaPath = folderMetaPath(folder);
    const stagedPath = metaStagingPath(metaPath);
    writeFileSync(stagedPath, readFileSync(metaPath, "utf-8"));
    assert.ok(existsSync(metaPath));
    assert.ok(existsSync(stagedPath));

    chmodSync(folder, 0o555);
    t.after(() => chmodSync(folder, 0o755));

    const result = await runScan(adapter);
    assert.ok(result);
    assert.ok(existsSync(metaPath));
    assert.ok(existsSync(stagedPath));

    const stillThere = await adapter.getWork(work.id);
    assert.ok(stillThere);
    assert.notEqual(stillThere.status, "missing");
  },
);

test("スキャン: Work IDを読めない退避ファイルはスキップし削除しない", async () => {
  const directory = makeTestDirectory("work-unregister-staged-corrupt");
  const root = join(directory.path, "lib");
  const folder = join(root, "RJ900027_staged_corrupt");
  mkdirSync(folder, { recursive: true });
  const stagedPath = join(folder, `.${META_FILE_NAME}.unregistering`);
  writeFileSync(stagedPath, "{ not valid json");

  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, root);
  await runScan(adapter);

  assert.ok(existsSync(stagedPath));
  assert.equal(readFileSync(stagedPath, "utf-8"), "{ not valid json");
});

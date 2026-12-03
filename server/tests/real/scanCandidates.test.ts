import {
  NO_DLSITE,
  REGISTER_ALL,
  excludeCandidates,
  listCandidates,
  registerCandidates,
  runScan,
} from "../helpers/scanLibrary.ts";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { spyOn } from "bun:test";
import { test } from "node:test";
import { Scanner } from "../../src/adapters/real/scanner.ts";
import { workspacePath } from "@mimimilli/shared";
import { createApp } from "../helpers/testApp.ts";
import { CandidatePoolChangedError } from "../../src/errors.ts";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { writeWav } from "../helpers/sampleLibrary.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";
import { configureRoot } from "../helpers/rootFolder.ts";

function snapshotTree(root: string): string[] {
  const snapshot: string[] = [];
  const visit = (directory: string, prefix: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      snapshot.push(path);
      if (entry.isDirectory()) visit(join(directory, entry.name), path);
    }
  };
  visit(root, "");
  return snapshot.sort();
}

test("候補一覧は最後のスキャン結果を返し、再帰走査しない", async (t) => {
  const directory = makeTestDirectory("scan-candidates-cache");
  t.after(directory.cleanup);
  const root = join(directory.path, "lib");
  const initial = join(root, "初期候補");
  mkdirSync(initial, { recursive: true });
  writeWav(join(initial, "track.wav"), 1);

  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, root);
  await runScan(adapter);

  const before = await listCandidates(adapter);
  assert.equal(before.length, 1);
  assert.equal(before[0]?.path, "初期候補");

  const added = join(root, "走査後追加");
  mkdirSync(added, { recursive: true });
  writeWav(join(added, "track.wav"), 1);

  const after = await listCandidates(adapter);
  assert.deepEqual(after, before);

  await runScan(adapter);
  assert.deepEqual(
    (await listCandidates(adapter)).map((candidate) => candidate.path).sort(),
    ["初期候補", "走査後追加"].sort(),
  );
});

test("選択した候補だけを登録し、除外した候補は以後返さない", async (t) => {
  const directory = makeTestDirectory("scan-candidates");
  t.after(directory.cleanup);
  const root = join(directory.path, "lib");
  const selected = join(root, "選択作品");
  const excluded = join(root, "除外作品");
  mkdirSync(selected, { recursive: true });
  mkdirSync(excluded, { recursive: true });
  writeWav(join(selected, "track.wav"), 1);
  writeWav(join(excluded, "track.wav"), 1);

  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, root);
  const beforeScan = snapshotTree(root);
  await runScan(adapter);
  assert.deepEqual(
    (await listCandidates(adapter)).map((candidate) => candidate.path).sort(),
    ["選択作品", "除外作品"].sort(),
  );
  assert.equal(existsSync(join(selected, "mimimilli.json")), false);
  assert.deepEqual(snapshotTree(root), beforeScan, "scanは候補フォルダーへ一切書き込まない");

  await excludeCandidates(adapter, ["除外作品"]);
  assert.deepEqual(await listCandidates(adapter), [
    {
      path: "選択作品",
      inferredTitle: "選択作品",
      audioFileCount: 1,
      audioBreakdown: [{ extension: "wav", count: 1 }],
      rjCode: null,
      rjCodeEdited: false,
      dlsite: { state: "none" },
      missingWorks: [],
    },
  ]);

  const result = await registerCandidates(adapter, [workspacePath("選択作品")], REGISTER_ALL);
  assert.equal(result.registered.length, 1);
  assert.deepEqual(result.failures, []);
  assert.equal(existsSync(join(selected, "mimimilli.json")), true);
  assert.equal(existsSync(join(excluded, "mimimilli.json")), false);
  await assert.rejects(
    () => registerCandidates(adapter, [workspacePath("選択作品")], REGISTER_ALL),
    CandidatePoolChangedError,
  );
});

test("root変更後の候補登録・除外はCandidatePoolChangedErrorで拒否する", async (t) => {
  const directory = makeTestDirectory("scan-candidate-root-mismatch");
  t.after(directory.cleanup);
  const rootA = join(directory.path, "lib-a");
  const rootB = join(directory.path, "lib-b");
  const candidateDirA = join(rootA, "同名候補");
  const candidateDirB = join(rootB, "同名候補");
  mkdirSync(candidateDirA, { recursive: true });
  mkdirSync(candidateDirB, { recursive: true });
  writeWav(join(candidateDirA, "track.wav"), 1);
  writeWav(join(candidateDirB, "track.wav"), 1);

  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, rootA);
  await runScan(adapter);
  assert.deepEqual(
    (await listCandidates(adapter)).map((candidate) => candidate.path),
    ["同名候補"],
  );

  await configureRoot(adapter, rootB);

  await assert.rejects(
    () => registerCandidates(adapter, [workspacePath("同名候補")], REGISTER_ALL),
    CandidatePoolChangedError,
  );
  assert.equal(existsSync(join(candidateDirA, "mimimilli.json")), false);
  assert.equal(existsSync(join(candidateDirB, "mimimilli.json")), false);

  await assert.rejects(() => excludeCandidates(adapter, ["同名候補"]), CandidatePoolChangedError);
});

test("rootフォルダー消失後の候補登録はCandidatePoolChangedError(409)で拒否する", async (t) => {
  const directory = makeTestDirectory("scan-candidate-root-missing");
  t.after(directory.cleanup);
  const root = join(directory.path, "lib");
  const candidateDir = join(root, "候補作品");
  mkdirSync(candidateDir, { recursive: true });
  writeWav(join(candidateDir, "track.wav"), 1);

  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, root);
  await runScan(adapter);
  assert.deepEqual(
    (await listCandidates(adapter)).map((candidate) => candidate.path),
    ["候補作品"],
  );

  // 外付けドライブのアンマウント等を模して、スキャン後にrootごと消す
  rmSync(root, { recursive: true, force: true });

  const app = directory.ownFn(createApp(adapter), (a) => a.shutdown());
  const response = await app.request("/api/scan/candidates/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      paths: ["候補作品"],
      apply: { title: true, cover: true, tags: true, url: true },
    }),
  });
  assert.equal(response.status, 409);
});

test("stale候補を含む一括登録は書込み前に全件拒否する", async (t) => {
  const directory = makeTestDirectory("scan-candidate-stale-preflight");
  t.after(directory.cleanup);
  const root = join(directory.path, "lib");
  const current = join(root, "現在の候補");
  mkdirSync(current, { recursive: true });
  writeWav(join(current, "track.wav"), 1);
  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, root);

  await assert.rejects(
    () =>
      registerCandidates(
        adapter,
        [workspacePath("現在の候補"), workspacePath("古い候補")],
        REGISTER_ALL,
      ),
    CandidatePoolChangedError,
  );
  assert.equal(existsSync(join(current, "mimimilli.json")), false);
});

test("files-kind: 除外→再スキャン→除外解除で候補が復活する", async (t) => {
  const directory = makeTestDirectory("scan-candidate-rescan-restore-files");
  t.after(directory.cleanup);
  const root = join(directory.path, "library");
  mkdirSync(join(root, "除外対象"), { recursive: true });
  mkdirSync(join(root, "他の作品"), { recursive: true });
  writeWav(join(root, "除外対象", "track.wav"), 1);
  writeWav(join(root, "他の作品", "track.wav"), 1);
  const database = {
    kind: "files" as const,
    catalogPath: join(directory.path, "data", "db", "catalog.sqlite"),
    userPath: join(directory.path, "data", "db", "user.sqlite"),
  };
  const adapter = directory.own(
    createTestRealAdapter({
      database,
      dataRoot: join(directory.path, "data"),
      thumbnailCacheDir: join(directory.path, "data", "cache", "thumbnails"),
    }),
  );
  await configureRoot(adapter, root);
  await runScan(adapter);
  await excludeCandidates(adapter, ["除外対象"]);
  assert.deepEqual(
    (await listCandidates(adapter)).map((candidate) => candidate.path),
    ["他の作品"],
  );

  await runScan(adapter);

  await adapter.restoreScanCandidateExclusions(["除外対象"]);
  assert.deepEqual(
    (await listCandidates(adapter)).map((candidate) => candidate.path).sort(),
    ["他の作品", "除外対象"].sort(),
  );
});

test("候補除外はuser DBを再オープンしても保持される", async (t) => {
  const directory = makeTestDirectory("scan-candidate-exclusion-persistence");
  t.after(directory.cleanup);
  const root = join(directory.path, "library");
  mkdirSync(join(root, "除外対象"), { recursive: true });
  writeWav(join(root, "除外対象", "track.wav"), 1);
  const database = {
    kind: "files" as const,
    catalogPath: join(directory.path, "data", "db", "catalog.sqlite"),
    userPath: join(directory.path, "data", "db", "user.sqlite"),
  };
  const options = {
    database,
    dataRoot: join(directory.path, "data"),
    thumbnailCacheDir: join(directory.path, "data", "cache", "thumbnails"),
  };
  const first = createTestRealAdapter(options);
  await configureRoot(first, root);
  await runScan(first);
  await excludeCandidates(first, ["除外対象"]);
  await first.close();

  const reopened = directory.own(createTestRealAdapter(options));
  assert.deepEqual(await listCandidates(reopened), []);
});

test("スキャン候補の親登録は配下の子作品がある場合に失敗し子は残る", async (t) => {
  const directory = makeTestDirectory("scan-candidate-parent-descendants");
  t.after(directory.cleanup);
  const root = join(directory.path, "lib");
  const parent = join(root, "親フォルダー");
  const child = join(parent, "子作品");
  mkdirSync(child, { recursive: true });
  writeWav(join(parent, "intro.wav"), 1);
  writeWav(join(child, "track.wav"), 1);

  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, root);
  const app = createApp(adapter);
  const childRes = await app.request("/api/works", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: workspacePath("親フォルダー/子作品"),
      title: "子作品",
      ...NO_DLSITE,
    }),
  });
  assert.equal(childRes.status, 201);
  const childWork = await childRes.json();

  await runScan(adapter);
  const candidates = await listCandidates(adapter);
  assert.ok(candidates.some((candidate) => candidate.path === "親フォルダー"));

  const result = await registerCandidates(adapter, [workspacePath("親フォルダー")], REGISTER_ALL);
  assert.deepEqual(result.registered, []);
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0]?.message ?? "", /配下に登録済み作品が1件あります/);

  assert.ok(await adapter.getWork(childWork.snapshot.id));
  assert.equal(existsSync(join(child, "mimimilli.json")), true);
  assert.equal(existsSync(join(parent, "mimimilli.json")), false);
});

test("メタは書けたが投影が済んでいない候補は、候補一覧に戻らない", async (t) => {
  const directory = makeTestDirectory("scan-candidates-written-meta");
  t.after(directory.cleanup);
  const root = join(directory.path, "lib");
  const folder = join(root, "投影待ち");
  mkdirSync(folder, { recursive: true });
  writeWav(join(folder, "track.wav"), 1);
  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, root);
  await runScan(adapter);
  assert.deepEqual(
    (await listCandidates(adapter)).map((candidate) => candidate.path),
    ["投影待ち"],
  );

  const projection = spyOn(Scanner.prototype, "projectPrepared").mockImplementation(
    async (prepared) => ({
      status: "unpublished",
      reason: "error",
      snapshot: {
        meta: prepared.meta,
        bytes: prepared.bytes,
        sourceRevision: prepared.revisions.sourceRevision,
      },
    }),
  );
  t.after(() => projection.mockRestore());
  const result = await registerCandidates(adapter, ["投影待ち"], REGISTER_ALL);
  assert.equal(result.registered.length, 1);
  assert.ok(existsSync(join(folder, "mimimilli.json")));
  assert.deepEqual(await listCandidates(adapter), []);
});

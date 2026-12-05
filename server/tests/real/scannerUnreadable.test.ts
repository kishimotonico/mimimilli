// スキャン中のディレクトリ読み取り失敗が missing 誤判定へ流れないことの検証。
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { workspacePath } from "@mimimilli/shared";
import { join } from "node:path";
import { test } from "node:test";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { openDb } from "../../src/adapters/real/db.ts";
import { Scanner } from "../../src/adapters/real/scanner.ts";
import { createWorkRepos, getTestWork } from "../helpers/workTestUtils.ts";
import { writeWav } from "../helpers/sampleLibrary.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";
import { configureRoot } from "../helpers/rootFolder.ts";
import { runScan } from "../helpers/scanLibrary.ts";

const skipOnWindows = process.platform === "win32" && "Windows の chmod は読取拒否にならない";

function metaWithSingleTrack(id: string, title: string): unknown {
  return {
    formatVersion: 1,
    id,
    title,
    playlists: [
      {
        id: crypto.randomUUID(),
        name: "default",
        tracks: [{ id: crypto.randomUUID(), title: "track", file: "track.wav" }],
      },
    ],
    defaultPlaylistId: null,
  };
}

function withRestoredMode(
  path: string,
  mode: number,
  fn: () => Promise<void>,
): () => Promise<void> {
  return async () => {
    chmodSync(path, 0o000);
    try {
      await fn();
    } finally {
      chmodSync(path, mode);
    }
  };
}

test(
  "ルート読取失敗: スキャンがエラー終了し missing 更新されない",
  { skip: skipOnWindows },
  async (t) => {
    const directory = makeTestDirectory("scan-root-unreadable");
    t.after(directory.cleanup);
    const root = join(directory.path, "lib");
    const workDir = join(root, "work");
    const workId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    mkdirSync(workDir, { recursive: true });
    writeWav(join(workDir, "track.wav"), 1);
    writeFileSync(
      join(workDir, "mimimilli.json"),
      JSON.stringify(metaWithSingleTrack(workId, "work")),
    );

    const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
    await configureRoot(adapter, root);
    await runScan(adapter);

    const workBefore = await adapter.getWork(workId);
    assert.equal(workBefore?.status, "ok");

    const rootMode = statSync(root).mode & 0o777;
    t.after(() => chmodSync(root, rootMode));
    await withRestoredMode(root, rootMode, async () => {
      await assert.rejects(runScan(adapter), /ルートフォルダーを読み取れません/);
    })();

    const workAfter = await adapter.getWork(workId);
    assert.equal(workAfter?.status, "ok");
  },
);

test(
  "サブツリー読取失敗: 配下の既存作品は missing 化されず結果に報告される",
  { skip: skipOnWindows },
  async (t) => {
    const directory = makeTestDirectory("scan-subtree-unreadable");
    t.after(directory.cleanup);
    const root = join(directory.path, "lib");
    const accessibleDir = join(root, "accessible");
    const blockedDir = join(root, "blocked", "nested");
    const accessibleId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const blockedId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

    for (const [dir, id, title] of [
      [accessibleDir, accessibleId, "accessible-work"],
      [blockedDir, blockedId, "blocked-work"],
    ] as const) {
      mkdirSync(dir, { recursive: true });
      writeWav(join(dir, "track.wav"), 1);
      writeFileSync(join(dir, "mimimilli.json"), JSON.stringify(metaWithSingleTrack(id, title)));
    }

    const db = directory.own(openDb({ kind: "memory" }));
    const repos = createWorkRepos(db);
    const scanner = new Scanner(db, repos);
    await scanner.scan(root);

    assert.equal((await getTestWork(db, accessibleId, root))?.status, "ok");
    assert.equal((await getTestWork(db, blockedId, root))?.status, "ok");

    const blockedRoot = join(root, "blocked");
    const blockedMode = statSync(blockedRoot).mode & 0o777;
    t.after(() => chmodSync(blockedRoot, blockedMode));
    await withRestoredMode(blockedRoot, blockedMode, async () => {
      const { result } = await scanner.scan(root);
      assert.ok(result.unreadablePaths.includes(workspacePath("blocked")));
      assert.equal((await getTestWork(db, blockedId, root))?.status, "ok");
      assert.equal((await getTestWork(db, accessibleId, root))?.status, "ok");
    })();
  },
);

test(
  "サブツリー読取失敗: 読取可能な削除作品は引き続き missing になる",
  { skip: skipOnWindows },
  async (t) => {
    const directory = makeTestDirectory("scan-subtree-missing-still-works");
    t.after(directory.cleanup);
    const root = join(directory.path, "lib");
    const accessibleDir = join(root, "accessible");
    const blockedDir = join(root, "blocked");
    const removedDir = join(root, "removed");
    const accessibleId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const blockedId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const removedId = "ffffffff-ffff-4fff-8fff-ffffffffffff";

    for (const [dir, id, title] of [
      [accessibleDir, accessibleId, "accessible-work"],
      [blockedDir, blockedId, "blocked-work"],
      [removedDir, removedId, "removed-work"],
    ] as const) {
      mkdirSync(dir, { recursive: true });
      writeWav(join(dir, "track.wav"), 1);
      writeFileSync(join(dir, "mimimilli.json"), JSON.stringify(metaWithSingleTrack(id, title)));
    }

    const db = directory.own(openDb({ kind: "memory" }));
    const repos = createWorkRepos(db);
    const scanner = new Scanner(db, repos);
    await scanner.scan(root);

    rmSync(removedDir, { recursive: true });

    const blockedMode = statSync(blockedDir).mode & 0o777;
    t.after(() => chmodSync(blockedDir, blockedMode));
    await withRestoredMode(blockedDir, blockedMode, async () => {
      const { result } = await scanner.scan(root);
      assert.ok(result.unreadablePaths.includes(workspacePath("blocked")));
      assert.equal((await getTestWork(db, blockedId, root))?.status, "ok");
      assert.equal((await getTestWork(db, removedId, root))?.status, "missing");
      assert.equal((await getTestWork(db, accessibleId, root))?.status, "ok");
      assert.equal(result.missing, 1);
    })();
  },
);

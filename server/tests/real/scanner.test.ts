import {
  REGISTER_ALL,
  listCandidates,
  registerCandidates,
  runScan,
} from "../helpers/scanLibrary.ts";
// real アダプタのスキャナー結合テスト。
// サンプルライブラリ構成（tests/helpers/sampleLibrary.ts）:
//   dlsite/RJ900001_テスト作品/ … メタなし（mp3/ に 2秒+3秒 の WAV、cover.jpg）→ 自動生成対象
//   dlsite/RJ900002_既存メタ/   … mimimilli.json あり、トラック1本欠損 → status "error"
import { prepareSingleMeta } from "../../src/adapters/real/scanRegister.ts";
import assert from "node:assert/strict";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { workspacePath } from "@mimimilli/shared";
import { listWorks } from "../helpers/workList.ts";
import { createTestRealAdapter } from "../helpers/realAdapter.ts";
import { openDb, type Db } from "../../src/adapters/real/db.ts";
import { Scanner } from "../../src/adapters/real/scanner.ts";
import { ScanCancelledError } from "../../src/adapters/real/scanWalk.ts";
import { audioProbeCache } from "../../src/adapters/real/catalogSchema.ts";
import { readMetaSource } from "../../src/adapters/real/meta.ts";
import { createWorkRepos, getTestWork, saveTestResume } from "../helpers/workTestUtils.ts";
import { makeSampleLibrary, writeWav } from "../helpers/sampleLibrary.ts";
import { makeTestDirectory, makeTestScope } from "../helpers/testDirectory.ts";
import { configureRoot } from "../helpers/rootFolder.ts";
import { nextRecordedAt } from "../helpers/recordedAt.ts";

async function setup() {
  const lib = makeSampleLibrary();
  const adapter = lib.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, lib.root);
  await runScan(adapter);
  const result = await registerCandidates(
    adapter,
    (await listCandidates(adapter)).map((candidate) => candidate.path),
    REGISTER_ALL,
  );
  const candidateWorkId = result.registered[0]!.workId;
  return { ...lib, adapter, candidateWorkId: candidateWorkId! };
}

function countWorkStates(db: Db): number {
  const row = db.sqlite.query("SELECT COUNT(*) AS total FROM user.work_states").get() as {
    total: number;
  };
  return row.total;
}

test("初回スキャン: 登録済みmimimilli.jsonを投影し、候補を自動登録しない", async () => {
  const { adapter, candidateWorkId, existingWorkId, root } = await setup();
  const result = await runScan(adapter);

  assert.equal(result.registered, 1);
  assert.equal(result.insertedWorkIds.length, 0);
  assert.equal(result.missing, 0);

  // 明示登録したmimimilli.jsonは作品ルートにだけ存在する。
  const generatedMeta = join(root, "dlsite", "RJ900001_テスト作品", "mimimilli.json");
  assert.ok(existsSync(generatedMeta));
  const meta = JSON.parse(readFileSync(generatedMeta, "utf-8"));
  assert.equal(meta.coverImage, "cover.jpg");
  assert.match(meta.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(
    meta.variants[0].id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  assert.equal(meta.defaultVariantId, meta.variants[0].id);
  assert.equal(meta.variants[0].tracks.length, 2);
  assert.ok(
    meta.variants[0].tracks.every((track: { id: string }) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(track.id),
    ),
  );
  assert.equal(meta.variants[0].tracks[0].file, "mp3/01_intro.wav");
  assert.deepEqual(meta.dlsite, {
    rjCode: "RJ900001",
    status: "none",
    appliedTags: [],
  });

  // duration プローブ（2秒 + 3秒）
  const generated = await adapter.getWork(candidateWorkId);
  assert.ok(generated);
  assert.ok(generated.totalDurationSec !== null);
  assert.ok(
    Math.abs(generated.totalDurationSec - 5) < 0.05,
    `expected ~5, got ${generated.totalDurationSec}`,
  );
  // カバー寸法がSharpで計測されDBへ永続化・DTOへ投影されている（writeSampleCoverは6x4 JPEG）
  assert.equal(generated!.cover?.image, "cover.jpg");
  assert.deepEqual(generated!.cover?.dimensions, { width: 6, height: 4 });
  assert.equal(typeof generated!.cover?.version, "string");
  assert.ok(generated!.cover!.version.length > 0);
  assert.equal(result.coverErrors, 0);

  // 欠損トラックの作品は error
  const existing = await adapter.getWork(existingWorkId);
  assert.ok(existing);
  assert.equal(existing.status, "error");
  assert.match(existing.errorMessage ?? "", /missing\.wav/);
  assert.equal(existing.dlsite.rjCode, "RJ900002");
});

test("DLsite状態: mimimilli.jsonのdlsite.statusに取得失敗の一時値が残っていると丸めず投影を更新しない", async () => {
  const { adapter, existingWorkId, root } = await setup();
  await runScan(adapter);
  const before = await adapter.getWork(existingWorkId);
  const metaPath = join(root, "dlsite", "RJ900002_既存メタ", "mimimilli.json");
  const meta = JSON.parse(readFileSync(metaPath, "utf-8"));
  meta.dlsite = {
    rjCode: "RJ7654321",
    status: "error",
    lastAttemptAt: "2026-07-12T00:00:00.000Z",
    error: "一時的な取得失敗",
    errorKind: null,
    appliedTags: ["genre/耳かき"],
  };
  writeFileSync(metaPath, JSON.stringify(meta, null, 2));

  await runScan(adapter);
  assert.equal((await adapter.listScanDiagnostics()).invalidMetaFiles.length, 1);
  assert.equal(
    (await adapter.listScanDiagnostics()).invalidMetaFiles[0]?.path,
    "dlsite/RJ900002_既存メタ/mimimilli.json",
  );

  // 検証に失敗したmimimilli.jsonは再投影されず、既存のcatalog投影がそのまま残る。
  const restored = await adapter.getWork(existingWorkId);
  assert.deepEqual(restored?.dlsite, before?.dlsite);

  // 自動修復はしない。旧状態値はユーザーの手動移行コマンドで除去する（ADR-0027）。
  const rawMeta = JSON.parse(readFileSync(metaPath, "utf-8"));
  assert.equal(rawMeta.dlsite.status, "error");
});

test("移動追従: フォルダー移動後も同一 ID で path 更新・DB固有情報を保持", async () => {
  const { adapter, existingWorkId, root } = await setup();
  await runScan(adapter);
  await adapter.patchWorkBookmark(existingWorkId, { bookmarked: true });

  const oldDir = join(root, "dlsite", "RJ900002_既存メタ");
  const newDir = join(root, "RJ900002_移動先");
  renameSync(oldDir, newDir);

  const result = await runScan(adapter);
  assert.equal(result.missing, 0);

  const work = await adapter.getWork(existingWorkId);
  assert.ok(work);
  assert.ok(work.physicalPath.endsWith("RJ900002_移動先"));
  assert.equal(work.bookmarked, true);
});

test("行方不明: フォルダー削除後の再スキャンで missing になる", async () => {
  const { adapter, existingWorkId, root } = await setup();
  await runScan(adapter);

  rmSync(join(root, "dlsite", "RJ900002_既存メタ"), { recursive: true });
  const result = await runScan(adapter);

  assert.equal(result.missing, 1);
  const work = await adapter.getWork(existingWorkId);
  assert.equal(work?.status, "missing");
});

test("UUID 重複: 後に検出された方が再採番されメタファイルへ書き戻される", async () => {
  const lib = makeSampleLibrary();
  const root = join(lib.baseDir, "lib-dup");
  const id = "22222222-2222-4222-8222-222222222222";
  const variantId = "33333333-3333-4333-8333-333333333333";
  const trackId = "44444444-4444-4444-8444-444444444444";
  for (const name of ["work-a", "work-b"]) {
    mkdirSync(join(root, name), { recursive: true });
    writeWav(join(root, name, "track.wav"), 1);
    writeFileSync(
      join(root, name, "mimimilli.json"),
      JSON.stringify({
        formatVersion: 1,
        id,
        title: name,
        variants: [
          {
            id: variantId,
            name: "default",
            tracks: [{ id: trackId, title: "t", file: "track.wav" }],
          },
        ],
        defaultVariantId: variantId,
      }),
    );
  }
  const adapter = lib.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, root);
  const result = await runScan(adapter);

  assert.equal(result.registered, 0);
  const metaA = JSON.parse(readFileSync(join(root, "work-a", "mimimilli.json"), "utf-8"));
  const metaB = JSON.parse(readFileSync(join(root, "work-b", "mimimilli.json"), "utf-8"));
  assert.equal(metaA.id, id);
  assert.equal(metaB.id, id);
  const works = await listWorks(adapter);
  assert.equal(works.total, 0);
});

test("メタ不正: 壊れた JSON は errors にカウントされスキャン自体は成功する", async () => {
  const { adapter, root } = await setup();
  const brokenDir = join(root, "broken-work");
  mkdirSync(brokenDir, { recursive: true });
  writeWav(join(brokenDir, "track.wav"), 1);
  writeFileSync(join(brokenDir, "mimimilli.json"), "{ これは JSON ではない");

  const result = await runScan(adapter);
  assert.equal(result.errors, 1);
  assert.equal(result.registered, 1); // 既存メタ作品は通常どおり登録される
  // メタ不正フォルダーは「メタあり」扱いなので自動生成はされない
  assert.equal(result.insertedWorkIds.length, 0);
  assert.equal((await adapter.listScanDiagnostics()).invalidMetaFiles.length, 1);
  assert.equal(
    (await adapter.listScanDiagnostics()).invalidMetaFiles[0]?.path,
    "broken-work/mimimilli.json",
  );
  assert.equal(
    (await adapter.listScanDiagnostics()).invalidMetaFiles[0]?.message,
    'mimimilli.json 1行目: 「"」で囲まれていない文字がある',
  );
});

test("メタ不正: mimimilli.jsonのdlsite.statusに取得失敗の一時値（not_found/error）が残っていると丸めず invalidMetaFiles として診断する", async () => {
  const { adapter, root } = await setup();
  const staleDir = join(root, "stale-dlsite-status");
  mkdirSync(staleDir, { recursive: true });
  writeWav(join(staleDir, "track.wav"), 1);
  writeFileSync(
    join(staleDir, "mimimilli.json"),
    JSON.stringify({
      formatVersion: 1,
      id: "99999999-9999-4999-8999-999999999999",
      title: "旧DLsite状態が残った作品",
      variants: [],
      defaultVariantId: null,
      dlsite: { rjCode: "RJ123456", status: "error", appliedTags: [] },
    }),
  );

  const result = await runScan(adapter);
  assert.equal(result.registered, 1); // 既存メタ作品は通常どおり登録される
  assert.equal(result.insertedWorkIds.length, 0);
  assert.equal((await adapter.listScanDiagnostics()).invalidMetaFiles.length, 1);
  assert.equal(
    (await adapter.listScanDiagnostics()).invalidMetaFiles[0]?.path,
    "stale-dlsite-status/mimimilli.json",
  );
  assert.equal(
    (await adapter.listScanDiagnostics()).invalidMetaFiles[0]?.message,
    'mimimilli.json 1行目: dlsite.status が使えない値（"error"）',
  );
});

test("メタ不正: variants と defaultVariantId が無い mimimilli.json は invalidMetaFiles に載りトラックが消えない", async () => {
  const { adapter, root } = await setup();
  const oldDir = join(root, "old-playlists-key");
  mkdirSync(oldDir, { recursive: true });
  writeWav(join(oldDir, "track.wav"), 1);
  writeFileSync(
    join(oldDir, "mimimilli.json"),
    JSON.stringify({
      formatVersion: 1,
      id: "88888888-8888-4888-8888-888888888888",
      title: "旧キーの作品",
      playlists: [],
      defaultPlaylistId: null,
    }),
  );

  const result = await runScan(adapter);
  const { invalidMetaFiles } = await adapter.listScanDiagnostics();
  assert.equal(result.insertedWorkIds.length, 0);
  assert.equal(invalidMetaFiles.length, 1);
  assert.equal(invalidMetaFiles[0]?.path, "old-playlists-key/mimimilli.json");
  assert.match(invalidMetaFiles[0]?.message ?? "", /variants/);
  assert.equal(await adapter.getWork("88888888-8888-4888-8888-888888888888"), null);
});

test("大量ディレクトリの走査中、walking フェーズの進捗イベントが複数回発火する（同期walkの詰まり修正の検証）", async () => {
  const lib = makeSampleLibrary();
  const root = join(lib.baseDir, "lib-many-dirs");
  const dirCount = 120;
  for (let i = 0; i < dirCount; i++) {
    mkdirSync(join(root, `dir-${i}`), { recursive: true });
  }
  const adapter = lib.own(createTestRealAdapter({ database: { kind: "memory" } }));
  await configureRoot(adapter, root);

  const walkingEvents: { processed: number; total: number }[] = [];
  await runScan(adapter, {
    onProgress: (event) => {
      if (event.type === "progress" && event.phase === "walking") {
        walkingEvents.push({ processed: event.processed, total: event.total });
      }
    },
  });

  // root自身 + 120個の子ディレクトリ = 121回の readdir。WALK_PROGRESS_INTERVAL(50)ごとに
  // emitされるため、初回(processed=0)に加えて途中経過が複数回届くはず
  // （同期walkのままなら完了までemitされず、この時点で1件しか届かない）
  assert.ok(
    walkingEvents.length >= 3,
    `walking イベントが複数回発火すること: ${walkingEvents.length}`,
  );
  assert.equal(walkingEvents[0]!.processed, 0);
  const processedValues = walkingEvents.map((e) => e.processed);
  for (let i = 1; i < processedValues.length; i++) {
    assert.ok(processedValues[i]! > processedValues[i - 1]!, "processed は単調増加");
  }
  assert.ok(
    walkingEvents.every((e) => e.total === 0),
    "total は不定(0)のまま",
  );
});

test("登録済み作品のメタが壊れた場合は missing ではなく error にする", async () => {
  const { adapter, existingWorkId, root } = await setup();
  await runScan(adapter);
  const metaPath = join(root, "dlsite", "RJ900002_既存メタ", "mimimilli.json");
  writeFileSync(metaPath, "{ broken");

  const result = await runScan(adapter);
  const work = await adapter.getWork(existingWorkId);

  assert.equal(result.errors, 1);
  assert.equal(result.missing, 0);
  assert.equal(work?.status, "error");
  assert.equal(work?.errorMessage, 'mimimilli.json 1行目: 「"」で囲まれていない文字がある');
});

// ── 増分スキャン ─────────────────────────────────────────────────

test("増分スキャン: 完全未変更の作品は2回目以降スキップされる", async () => {
  const { adapter } = await setup();
  const first = await runScan(adapter);
  assert.equal(first.skipped, 1);
  assert.equal(first.registered, 1);
  assert.equal(first.insertedWorkIds.length, 0);

  const second = await runScan(adapter);
  assert.equal(second.registered, 1); // error状態の既存メタは毎回再評価
  assert.equal(second.insertedWorkIds.length, 0);
  assert.equal(second.skipped, 1); // 正常な自動生成メタのみスキップ
  assert.equal(second.missing, 0);
  assert.equal(second.errors, 0);
});

test("増分スキャン: スキップした作品もVariant/Trackとresumeを維持する", async () => {
  const { adapter, candidateWorkId } = await setup();
  const workId = candidateWorkId;
  const before = await adapter.getWork(workId);
  assert.ok(before);
  const variant = before!.variants[0]!;
  const track = variant.tracks[0]!;
  assert.ok(
    await adapter.saveResume(workId, {
      variantId: variant.id,
      trackId: track.id,
      offsetSec: 1,
      at: nextRecordedAt(),
    }),
  );

  const second = await runScan(adapter);
  assert.equal(second.skipped, 1);
  assert.deepEqual((await adapter.getWork(workId))?.resume, {
    variantId: variant.id,
    trackId: track.id,
    offsetSec: 1,
  });
});

test("増分スキャン: source revisionが変わった不正mimimilli.jsonはerrorとして検出する", async () => {
  const { adapter, root } = await setup();
  await runScan(adapter);
  const metaPath = join(root, "dlsite", "RJ900001_テスト作品", "mimimilli.json");
  const meta = JSON.parse(readFileSync(metaPath, "utf-8")) as Record<string, unknown>;
  meta.createdAt = "これはISO日時ではない";
  writeFileSync(metaPath, JSON.stringify(meta, null, 2));

  const second = await runScan(adapter);
  assert.equal(second.skipped, 0);
  assert.equal(second.errors, 1);
  assert.deepEqual(
    (await adapter.listScanDiagnostics()).invalidMetaFiles.map((metaFile) => metaFile.path),
    ["dlsite/RJ900001_テスト作品/mimimilli.json"],
  );
});

test("増分スキャン: mimimilli.json bytesが変われば未知キーだけでも再投影する", async () => {
  const directory = makeTestDirectory("raw-fingerprint-projection");
  const root = join(directory.path, "lib");
  const workDir = join(root, "work");
  const workId = "12345678-1234-4234-8234-123456789012";
  const variantId = "22345678-1234-4234-8234-123456789012";
  const trackId = "32345678-1234-4234-8234-123456789012";
  mkdirSync(workDir, { recursive: true });
  writeWav(join(workDir, "track.wav"), 1);
  writeFileSync(
    join(workDir, "mimimilli.json"),
    JSON.stringify({
      id: workId,
      formatVersion: 1,
      title: "unknown fields",
      urls: [{ label: "source", url: "https://example.com", ignored: "url" }],
      variants: [
        {
          id: variantId,
          name: "default",
          ignored: "variant",
          tracks: [
            {
              id: trackId,
              title: "track",
              file: "track.wav",
              ignored: "track",
            },
          ],
        },
      ],
      defaultVariantId: variantId,
    }),
  );
  const db = directory.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const scanner = new Scanner(db, { query, catalog, user });
  await scanner.scan(root);

  // source revisionはexact bytesなので、未知キーだけの変更も再投影対象になる。
  const metaPath = join(workDir, "mimimilli.json");
  const meta = JSON.parse(readFileSync(metaPath, "utf-8")) as Record<string, unknown>;
  meta.unknown = "changed";
  writeFileSync(metaPath, JSON.stringify(meta, null, 2));

  let catalogUpsertCount = 0;
  let userUpsertCount = 0;
  const originalCatalogUpsert = catalog.upsertWorkCatalog.bind(catalog);
  const originalUserUpsert = user.upsertWorkUserState.bind(user);
  let probeCacheQueryCount = 0;
  const originalQuery = db.sqlite.query.bind(db.sqlite);
  catalog.upsertWorkCatalog = (work, options) => {
    catalogUpsertCount += 1;
    originalCatalogUpsert(work, options);
  };
  user.upsertWorkUserState = (work) => {
    userUpsertCount += 1;
    originalUserUpsert(work);
  };
  db.sqlite.query = ((sql: string, ...params: unknown[]) => {
    if (typeof sql === "string" && sql.includes("audio_probe_cache")) probeCacheQueryCount += 1;
    return (
      originalQuery as (sql: string, ...params: unknown[]) => ReturnType<typeof db.sqlite.query>
    )(sql, ...params);
  }) as unknown as Db["sqlite"]["query"];
  try {
    const { result: second } = await scanner.scan(root);
    assert.equal(second.skipped, 0);
    assert.equal(second.registered, 1);
    assert.equal(second.errors, 0);
  } finally {
    catalog.upsertWorkCatalog = originalCatalogUpsert;
    user.upsertWorkUserState = originalUserUpsert;
    db.sqlite.query = originalQuery;
  }
  assert.equal(catalogUpsertCount, 1);
  assert.equal(userUpsertCount, 1);
  assert.equal(probeCacheQueryCount, 1);
});

test("増分スキャン: 音声削除時は fingerprint 不一致で再処理され error になる", async () => {
  const { adapter, candidateWorkId, root } = await setup();
  const generatedId = candidateWorkId;

  const before = await adapter.getWork(generatedId);
  assert.equal(before?.status, "ok");

  rmSync(join(root, "dlsite", "RJ900001_テスト作品", "mp3", "01_intro.wav"));

  const second = await runScan(adapter);
  assert.equal(second.skipped, 0);
  assert.equal(second.missing, 0);

  const after = await adapter.getWork(generatedId);
  assert.equal(after?.status, "error");
  assert.match(after?.errorMessage ?? "", /01_intro\.wav/);
});

test("増分スキャン: 音声 mtime/size 変更時は duration が再計算される", async () => {
  const { adapter, candidateWorkId, root } = await setup();
  const generatedId = candidateWorkId;

  const before = await adapter.getWork(generatedId);
  assert.ok(before);
  assert.ok(before!.totalDurationSec !== null);
  const beforeDuration = before!.totalDurationSec!;

  // 01_intro.wav を 2秒 → 4秒 に差し替え、合計 duration が 2秒増えるはず
  writeWav(join(root, "dlsite", "RJ900001_テスト作品", "mp3", "01_intro.wav"), 4);

  const second = await runScan(adapter);
  assert.equal(second.skipped, 0);

  const after = await adapter.getWork(generatedId);
  assert.ok(after);
  assert.ok(after!.totalDurationSec !== null);
  assert.ok(
    Math.abs(after!.totalDurationSec! - (beforeDuration + 2)) < 0.05,
    `expected duration +2, before=${beforeDuration}, after=${after!.totalDurationSec}`,
  );
});

test("増分スキャン: 音声のmtimeだけが変わっても再処理する", async () => {
  const { adapter, root } = await setup();
  await runScan(adapter);
  const audioPath = join(root, "dlsite", "RJ900001_テスト作品", "mp3", "01_intro.wav");
  utimesSync(audioPath, new Date(), new Date(Date.now() + 2_000));

  const second = await runScan(adapter);
  assert.equal(second.skipped, 0);
  assert.equal(second.registered, 2);
});

test("増分スキャン: カバー画像の更新でも再処理する", async () => {
  const { adapter, root } = await setup();
  await runScan(adapter);
  const coverPath = join(root, "dlsite", "RJ900001_テスト作品", "cover.jpg");
  writeFileSync(coverPath, "updated cover image");

  const second = await runScan(adapter);
  assert.equal(second.skipped, 0);
  assert.equal(second.registered, 2);
});

test("カバー計測失敗: 画像が読めない場合は寸法NULLでcoverErrorsに計上され、DTOはcover:nullになる", async () => {
  const { adapter, candidateWorkId, root } = await setup();
  const coverPath = join(root, "dlsite", "RJ900001_テスト作品", "cover.jpg");
  writeFileSync(coverPath, "not an image");

  const first = await runScan(adapter);
  assert.equal(first.coverErrors, 1);
  const generated = await adapter.getWork(candidateWorkId);
  // 画像はあるが計測失敗＝表示可能なカバー無しとしてnull投影する（0/1で埋めない）
  assert.equal(generated!.cover, null);
  assert.equal(generated!.coverKind, "unmeasured");
  assert.equal(generated!.coverImage, "cover.jpg");

  // 寸法が欠損したままなのでearly skipは許可されず、次回スキャンでも再試行される
  const second = await runScan(adapter);
  assert.equal(second.skipped, 0);
  assert.equal(second.coverErrors, 1);
});

test("増分スキャン: ディレクトリ移動を同一 UUID で追跡し fingerprint を再計算する", async () => {
  const { adapter, existingWorkId, root } = await setup();
  await runScan(adapter);
  await adapter.patchWorkBookmark(existingWorkId, { bookmarked: true });

  const oldDir = join(root, "dlsite", "RJ900002_既存メタ");
  const newDir = join(root, "RJ900002_移動先");
  renameSync(oldDir, newDir);

  const second = await runScan(adapter);
  assert.equal(second.skipped, 1); // 自動生成作品は未変更のままスキップ
  assert.equal(second.missing, 0);

  const work = await adapter.getWork(existingWorkId);
  assert.ok(work);
  assert.ok(work!.physicalPath.endsWith("RJ900002_移動先"));
  assert.equal(work!.bookmarked, true);
});

function collectProgress(events: Array<{ phase: string; processed: number; total: number }>) {
  return (event: { type: string; phase?: string; processed?: number; total?: number }) => {
    if (event.type === "progress") {
      events.push({ phase: event.phase!, processed: event.processed!, total: event.total! });
    }
  };
}

test("増分スキャン: 作品情報の読み込みが reading フェーズで全作品数まで進み、登録は変更のある作品だけを数える", async () => {
  const { adapter } = await setup();
  await runScan(adapter);

  const events: Array<{ phase: string; processed: number; total: number }> = [];
  await runScan(adapter, { onProgress: collectProgress(events) });

  const phases = events.map((e) => e.phase).filter((p, i, all) => all.indexOf(p) === i);
  assert.deepEqual(phases, ["walking", "reading", "registering", "generating", "finalizing"]);

  const reading = events.filter((e) => e.phase === "reading");
  assert.deepEqual(reading[0], { phase: "reading", processed: 0, total: 2 });
  assert.deepEqual(reading[reading.length - 1], { phase: "reading", processed: 2, total: 2 });
  assert.ok(reading.every((e) => e.total === 2));
  for (let i = 1; i < reading.length; i++) {
    assert.ok(reading[i]!.processed >= reading[i - 1]!.processed, "processed は単調非減少");
  }

  // 欠損トラックを持つ作品は error 状態でスキップされず、登録の対象に残る
  const registering = events.filter((e) => e.phase === "registering");
  assert.deepEqual(registering[0], { phase: "registering", processed: 0, total: 1 });
  assert.deepEqual(registering[registering.length - 1], {
    phase: "registering",
    processed: 1,
    total: 1,
  });
});

test("増分スキャン: 変更のある作品が無いときは registering フェーズを出さない", async () => {
  const { adapter, root } = await setup();
  writeWav(join(root, "dlsite", "RJ900002_既存メタ", "missing.wav"), 1);
  await runScan(adapter);

  const events: Array<{ phase: string; processed: number; total: number }> = [];
  const result = await runScan(adapter, { onProgress: collectProgress(events) });

  assert.equal(result.skipped, 2);
  assert.ok(events.some((e) => e.phase === "reading" && e.processed === 2 && e.total === 2));
  assert.ok(events.every((e) => e.phase !== "registering"));
});

test("増分スキャン: 変更のない作品を同じIDでコピーすると、両方が重複として登録対象に残り元の作品は missing にならない", async () => {
  const { adapter, root, existingWorkId } = await setup();
  writeWav(join(root, "dlsite", "RJ900002_既存メタ", "missing.wav"), 1);
  await runScan(adapter);
  cpSync(join(root, "dlsite", "RJ900002_既存メタ"), join(root, "dlsite", "RJ900002_コピー"), {
    recursive: true,
  });

  const events: Array<{ phase: string; processed: number; total: number }> = [];
  const result = await runScan(adapter, { onProgress: collectProgress(events) });

  assert.equal(result.skipped, 1);
  assert.equal(result.missing, 0);
  const registering = events.filter((e) => e.phase === "registering");
  assert.deepEqual(registering[0], { phase: "registering", processed: 0, total: 2 });
  assert.equal((await adapter.getWork(existingWorkId))?.status, "ok");
  assert.equal((await adapter.listScanDiagnostics()).identityConflicts.length, 1);
});

test("作品情報の読み込み中も中止の要求に応じる", async () => {
  const { adapter } = await setup();
  await runScan(adapter);

  const controller = new AbortController();
  await assert.rejects(
    runScan(adapter, {
      signal: controller.signal,
      onProgress: (event) => {
        if (event.type === "progress" && event.phase === "reading") controller.abort();
      },
    }),
    ScanCancelledError,
  );
});

test("増分スキャン: error状態の作品はfingerprint一致でも再評価される", async () => {
  const { adapter, existingWorkId, root } = await setup();
  await runScan(adapter);
  const before = await adapter.getWork(existingWorkId);
  assert.equal(before?.status, "error");

  writeWav(join(root, "dlsite", "RJ900002_既存メタ", "missing.wav"), 1);

  const second = await runScan(adapter);
  assert.equal(second.skipped, 1);

  const after = await adapter.getWork(existingWorkId);
  assert.equal(after?.status, "ok");
  assert.equal(after?.errorMessage, null);
});

test("強制フルスキャン: fingerprint一致作品も含め全件再処理する", async () => {
  const { adapter } = await setup();
  await runScan(adapter);

  const second = await runScan(adapter, { full: true });
  assert.equal(second.skipped, 0);
  assert.equal(second.registered, 2);
});

test("error作品の再評価時はprobe cacheをバイパスし誤durationから回復する", async () => {
  const directory = makeTestDirectory("probe-cache-bypass-error");
  const root = join(directory.path, "lib");
  const workDir = join(root, "work");
  const workId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const variantId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const trackId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  mkdirSync(workDir, { recursive: true });
  const audioPath = join(workDir, "track.wav");
  writeWav(audioPath, 10);
  writeFileSync(
    join(workDir, "mimimilli.json"),
    JSON.stringify({
      formatVersion: 1,
      id: workId,
      title: "probe-cache-bypass",
      variants: [
        {
          id: variantId,
          name: "default",
          tracks: [{ id: trackId, title: "track", file: "track.wav", start: 5 }],
        },
      ],
      defaultVariantId: variantId,
    }),
  );

  const db = directory.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const scanner = new Scanner(db, { query, catalog, user });

  const stat = statSync(audioPath);
  db.catalog
    .insert(audioProbeCache)
    .values({
      path: audioPath,
      size: stat.size,
      mtimeMs: Math.floor(stat.mtimeMs),
      durationSec: 1,
    })
    .run();

  const { result: first } = await scanner.scan(root);
  assert.equal(first.registered, 1);
  const work = await getTestWork(db, workId, root);
  assert.ok(work);
  assert.equal(work!.status, "error");
  assert.match(work!.errorMessage ?? "", /開始位置がファイル長を超えています/);

  const { result: second } = await scanner.scan(root);
  assert.equal(second.registered, 1);
  const recovered = await getTestWork(db, workId, root);
  assert.equal(recovered!.status, "ok");
  assert.equal(recovered!.errorMessage, null);
});

test("増分スキャン: 2回目に検出したduplicate UUIDはidentity conflictとして公開しない", async () => {
  const { adapter, root } = await setup();
  await runScan(adapter);
  const sourceDir = join(root, "dlsite", "RJ900001_テスト作品");
  const duplicateDir = join(root, "duplicate-work");
  mkdirSync(duplicateDir, { recursive: true });
  writeWav(join(duplicateDir, "track.wav"), 1);
  const source = JSON.parse(readFileSync(join(sourceDir, "mimimilli.json"), "utf-8")) as Record<
    string,
    unknown
  >;
  source.title = "duplicate-work";
  source.variants = [
    {
      id: (source.variants as Array<Record<string, unknown>>)[0]!.id,
      name: "default",
      tracks: [
        {
          id: (
            (source.variants as Array<Record<string, unknown>>)[0]!.tracks as Array<
              Record<string, unknown>
            >
          )[0]!.id,
          title: "track",
          file: "track.wav",
        },
      ],
    },
  ];
  source.defaultVariantId = (source.variants as Array<Record<string, unknown>>)[0]!.id;
  writeFileSync(join(duplicateDir, "mimimilli.json"), JSON.stringify(source, null, 2));

  const second = await runScan(adapter);
  assert.equal(second.registered, 1);
  assert.equal(second.skipped, 0);
  const copiedMeta = JSON.parse(readFileSync(join(duplicateDir, "mimimilli.json"), "utf-8"));
  assert.equal(copiedMeta.id, source.id);
  assert.equal((await listWorks(adapter, { sort: "id-asc" })).total, 2);
});

function metaWithSingleTrack(id: string, title: string): unknown {
  return {
    formatVersion: 1,
    id,
    title,
    variants: [
      {
        id: crypto.randomUUID(),
        name: "default",
        tracks: [{ id: crypto.randomUUID(), title: "track", file: "track.wav" }],
      },
    ],
    defaultVariantId: null,
  };
}

test("probe cache は一括取得され作品数に比例しない", async () => {
  const directory = makeTestDirectory("probe-cache");
  const root = join(directory.path, "lib");
  const workCount = 50;
  for (let i = 0; i < workCount; i++) {
    const workDir = join(root, `work-${i}`);
    mkdirSync(workDir, { recursive: true });
    writeWav(join(workDir, "track.wav"), 1);
    writeFileSync(
      join(workDir, "mimimilli.json"),
      JSON.stringify(
        metaWithSingleTrack(`00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, `work-${i}`),
        null,
        2,
      ),
    );
  }

  const db = directory.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const scanner = new Scanner(db, { query, catalog, user });

  let queryCount = 0;
  const originalQuery = db.sqlite.query.bind(db.sqlite);
  db.sqlite.query = ((sql: string, ...params: unknown[]) => {
    if (typeof sql === "string" && sql.includes("audio_probe_cache")) {
      queryCount += 1;
    }
    return (
      originalQuery as (sql: string, ...params: unknown[]) => ReturnType<typeof db.sqlite.query>
    )(sql, ...params);
  }) as unknown as Db["sqlite"]["query"];
  try {
    await scanner.scan(root);
  } finally {
    db.sqlite.query = originalQuery;
  }

  // 50作品のトラックを一括取得するため、audio_probe_cache への SELECT は 1 回だけ。
  // トラックごとの個別 SELECT が発生していれば 50 回近くになる。
  assert.equal(
    queryCount,
    1,
    `probe cache へのアクセス数が作品数に比例しています (N=${workCount}, queries=${queryCount})`,
  );
});

test("probe cache一括取得は空集合を問い合わせず、重複排除して900件境界で分割する", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const { query } = createWorkRepos(db);
  let queryCount = 0;
  const originalQuery = db.sqlite.query.bind(db.sqlite);
  db.sqlite.query = ((sql: string, ...params: unknown[]) => {
    if (typeof sql === "string" && sql.includes("audio_probe_cache")) queryCount += 1;
    return (
      originalQuery as (sql: string, ...params: unknown[]) => ReturnType<typeof db.sqlite.query>
    )(sql, ...params);
  }) as unknown as Db["sqlite"]["query"];
  try {
    assert.deepEqual(query.fetchProbeCache([]), new Map());
    const paths = Array.from({ length: 901 }, (_, index) => `/audio/${index}.wav`);
    query.fetchProbeCache([...paths, paths[0]!, paths[900]!]);
  } finally {
    db.sqlite.query = originalQuery;
  }
  assert.equal(queryCount, 2);
});

test("変更済みの複数resume作品でもprobe cache SELECTは一括取得だけで済む", async () => {
  const directory = makeTestDirectory("scan-existing-state-map");
  const root = join(directory.path, "lib");
  const workIds = Array.from(
    { length: 3 },
    (_, index) => `22222222-2222-4222-8222-${String(index).padStart(12, "0")}`,
  );
  for (const [index, id] of workIds.entries()) {
    const workDir = join(root, `work-${index}`);
    mkdirSync(workDir, { recursive: true });
    writeWav(join(workDir, "track.wav"), 2);
    writeFileSync(
      join(workDir, "mimimilli.json"),
      JSON.stringify(metaWithSingleTrack(id, `work-${index}`)),
    );
  }
  const db = directory.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const scanner = new Scanner(db, { query, catalog, user });
  await scanner.scan(root);
  for (const id of workIds) {
    const work = (await getTestWork(db, id, root))!;
    const variant = work.variants[0]!;
    const track = variant.tracks[0]!;
    assert.ok(
      saveTestResume(catalog, user, id, {
        variantId: variant.id,
        trackId: track.id,
        offsetSec: 1,
        at: nextRecordedAt(),
      }),
    );
    const metaPath = join(root, work.title, "mimimilli.json");
    const meta = JSON.parse(readFileSync(metaPath, "utf-8")) as Record<string, unknown>;
    meta.title = `${work.title} updated`;
    writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  }

  let queryCount = 0;
  const originalQuery = db.sqlite.query.bind(db.sqlite);
  db.sqlite.query = ((sql: string, ...params: unknown[]) => {
    if (typeof sql === "string" && sql.includes("audio_probe_cache")) queryCount += 1;
    return (
      originalQuery as (sql: string, ...params: unknown[]) => ReturnType<typeof db.sqlite.query>
    )(sql, ...params);
  }) as unknown as Db["sqlite"]["query"];
  try {
    await scanner.scan(root);
  } finally {
    db.sqlite.query = originalQuery;
  }
  assert.equal(queryCount, 1);
});

test("scanのpublishは件数にかかわらず単一catalog transactionで処理される", async () => {
  const directory = makeTestDirectory("batch-transaction");
  const root = join(directory.path, "lib");
  const workCount = 5;
  for (let i = 0; i < workCount; i++) {
    const workDir = join(root, `work-${i}`);
    mkdirSync(workDir, { recursive: true });
    writeWav(join(workDir, "track.wav"), 1);
    writeFileSync(
      join(workDir, "mimimilli.json"),
      JSON.stringify(
        metaWithSingleTrack(`11111111-1111-4111-8111-${String(i).padStart(12, "0")}`, `work-${i}`),
        null,
        2,
      ),
    );
  }

  const db = directory.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const scanner = new Scanner(db, { query, catalog, user }, { upsertBatchSize: 2 });

  let catalogTransactionCount = 0;
  let userTransactionCount = 0;
  const originalCatalogTransaction = db.transaction;
  const originalUserTransaction = db.userTransaction;
  db.transaction = <T>(callback: () => T): T => {
    catalogTransactionCount += 1;
    return originalCatalogTransaction(callback);
  };
  db.userTransaction = <T>(callback: () => T): T => {
    userTransactionCount += 1;
    return originalUserTransaction(callback);
  };

  await scanner.scan(root);

  assert.equal(catalogTransactionCount, 1);
  assert.equal(userTransactionCount, 1);
  assert.equal(query.countWorksByStatus("ok"), workCount);
});

test("upsertBatchSizeは有限の正整数だけを受け付ける", (t) => {
  const scope = makeTestScope();
  t.after(scope.cleanup);
  const db = scope.own(openDb({ kind: "memory" }));
  const repos = createWorkRepos(db);
  for (const upsertBatchSize of [0, -1, 1.5, Number.POSITIVE_INFINITY]) {
    assert.throws(() => new Scanner(db, repos, { upsertBatchSize }), /有限の正整数/);
  }
});

test("staging後にmimimilli.jsonが変わった作品はpublishせず旧投影を維持する", async () => {
  const directory = makeTestDirectory("scan-source-changed-before-publish");
  const root = join(directory.path, "lib");
  const workDir = join(root, "work");
  const id = "77777777-7777-4777-8777-777777777777";
  mkdirSync(workDir, { recursive: true });
  writeWav(join(workDir, "track.wav"), 1);
  const metaPath = join(workDir, "mimimilli.json");
  writeFileSync(
    metaPath,
    JSON.stringify({
      ...(metaWithSingleTrack(id, "before") as Record<string, unknown>),
      coverImage: "cover.jpg",
    }),
  );
  writeFileSync(join(workDir, "cover.jpg"), "cover");

  const db = directory.own(openDb({ kind: "memory" }));
  const repos = createWorkRepos(db);
  const initial = new Scanner(db, repos, { measureCover: async () => null });
  await initial.scan(root);

  let changed = false;
  const scanner = new Scanner(db, repos, {
    measureCover: async () => {
      if (!changed) {
        changed = true;
        const meta = JSON.parse(readFileSync(metaPath, "utf-8")) as Record<string, unknown>;
        meta.title = "after";
        writeFileSync(metaPath, JSON.stringify(meta));
      }
      return null;
    },
  });
  await scanner.scan(root, { full: true });

  assert.equal((await getTestWork(db, id, root))?.title, "before");
  const row = db.sqlite
    .query("SELECT verification_status AS status FROM works WHERE id = ?")
    .get(id) as { status: string };
  assert.equal(row.status, "unverified");
});

test("単一作品再投影は他作品のpresenceとidentity conflict診断を変更しない", async () => {
  const directory = makeTestDirectory("single-work-publish-isolated");
  const root = join(directory.path, "lib");
  const workA = join(root, "a");
  const workB = join(root, "b");
  const idA = "88888888-8888-4888-8888-888888888888";
  const idB = "99999999-9999-4999-8999-999999999999";
  for (const [dir, id, title] of [
    [workA, idA, "a"],
    [workB, idB, "b"],
  ] as const) {
    mkdirSync(dir, { recursive: true });
    writeWav(join(dir, "track.wav"), 1);
    writeFileSync(join(dir, "mimimilli.json"), JSON.stringify(metaWithSingleTrack(id, title)));
  }
  const db = directory.own(openDb({ kind: "memory" }));
  const repos = createWorkRepos(db);
  const scanner = new Scanner(db, repos, { measureCover: async () => null });
  await scanner.scan(root);
  repos.catalog.replaceIdentityConflicts([
    { kind: "identity_conflict", workId: idB, paths: [workspacePath("b"), workspacePath("copy")] },
  ]);
  const source = JSON.parse(readFileSync(join(workA, "mimimilli.json"), "utf-8")) as Record<
    string,
    unknown
  >;
  source.title = "a updated";
  writeFileSync(join(workA, "mimimilli.json"), JSON.stringify(source));
  const metaPath = join(workA, "mimimilli.json");
  await scanner.projectPrepared(prepareSingleMeta(metaPath, readMetaSource(metaPath)));
  assert.equal((await getTestWork(db, idB, root))?.status, "ok");
  assert.deepEqual(repos.catalog.listIdentityConflicts(), [
    { kind: "identity_conflict", workId: idB, paths: ["b", "copy"] },
  ]);
});

test("バッチ途中のcatalog書込失敗はcatalogのみロールバックされ、再スキャンできる", async () => {
  const directory = makeTestDirectory("batch-rollback");
  const root = join(directory.path, "lib");
  for (let index = 0; index < 2; index++) {
    const workDir = join(root, `work-${index}`);
    mkdirSync(workDir, { recursive: true });
    writeWav(join(workDir, "track.wav"), 1);
    writeFileSync(
      join(workDir, "mimimilli.json"),
      JSON.stringify(
        metaWithSingleTrack(
          `33333333-3333-4333-8333-${String(index).padStart(12, "0")}`,
          `work-${index}`,
        ),
      ),
    );
  }
  const db = directory.own(openDb({ kind: "memory" }));
  const { query, catalog, user } = createWorkRepos(db);
  const scanner = new Scanner(db, { query, catalog, user }, { upsertBatchSize: 2 });
  const originalCatalogUpsert = catalog.upsertWorkCatalog.bind(catalog);
  let calls = 0;
  catalog.upsertWorkCatalog = (work, options) => {
    calls += 1;
    if (calls === 2) throw new Error("injected catalog write failure");
    originalCatalogUpsert(work, options);
  };
  try {
    await assert.rejects(scanner.scan(root), /injected catalog write failure/);
  } finally {
    catalog.upsertWorkCatalog = originalCatalogUpsert;
  }
  assert.equal(query.countWorksByStatus("ok"), 0);
  assert.equal(countWorkStates(db), 2, "user先コミット済みのためwork_statesは孤児として残る");

  await scanner.scan(root);
  assert.equal(query.countWorksByStatus("ok"), 2);
  assert.equal(countWorkStates(db), 2);
});

test("user先コミット後のcatalog失敗はuser孤児を残すがopenDbは拒否せず再スキャンで収束する", async () => {
  const directory = makeTestDirectory("user-orphan-recovery");
  const catalogPath = join(directory.path, "catalog.sqlite");
  const userPath = join(directory.path, "user.sqlite");
  const root = join(directory.path, "lib");
  for (let index = 0; index < 2; index++) {
    const workDir = join(root, `work-${index}`);
    mkdirSync(workDir, { recursive: true });
    writeWav(join(workDir, "track.wav"), 1);
    writeFileSync(
      join(workDir, "mimimilli.json"),
      JSON.stringify(
        metaWithSingleTrack(
          `44444444-4444-4444-8444-${String(index).padStart(12, "0")}`,
          `work-${index}`,
        ),
      ),
    );
  }
  const db = openDb({ kind: "files", catalogPath, userPath });
  const { query, catalog, user } = createWorkRepos(db);
  const scanner = new Scanner(db, { query, catalog, user }, { upsertBatchSize: 2 });
  const originalCatalogUpsert = catalog.upsertWorkCatalog.bind(catalog);
  let calls = 0;
  catalog.upsertWorkCatalog = (work, options) => {
    calls += 1;
    if (calls === 2) throw new Error("injected catalog write failure");
    originalCatalogUpsert(work, options);
  };
  await assert.rejects(scanner.scan(root), /injected catalog write failure/);
  db.close();

  const reopened = directory.own(openDb({ kind: "files", catalogPath, userPath }));
  const reopenedRepos = createWorkRepos(reopened);
  assert.equal(reopenedRepos.query.countWorksByStatus("ok"), 0);
  assert.equal(countWorkStates(reopened), 2, "catalogに無いwork_states孤児は許容される");

  const recoveredScanner = new Scanner(reopened, reopenedRepos, {
    upsertBatchSize: 2,
  });
  await recoveredScanner.scan(root);
  assert.equal(reopenedRepos.query.countWorksByStatus("ok"), 2);
  assert.equal(countWorkStates(reopened), 2);
});

test("formatVersionが未対応のmimimilli.jsonはinvalidMetaFilesに未対応として載る", async () => {
  const { adapter, existingWorkId, root } = await setup();
  const metaPath = join(root, "dlsite", "RJ900002_既存メタ", "mimimilli.json");
  const meta = JSON.parse(readFileSync(metaPath, "utf-8"));
  meta.formatVersion = 2;
  writeFileSync(metaPath, JSON.stringify(meta, null, 2));

  await runScan(adapter, { full: true });

  assert.equal((await adapter.listScanDiagnostics()).invalidMetaFiles.length, 1);
  assert.equal(
    (await adapter.listScanDiagnostics()).invalidMetaFiles[0]?.path,
    "dlsite/RJ900002_既存メタ/mimimilli.json",
  );
  assert.equal(
    (await adapter.listScanDiagnostics()).invalidMetaFiles[0]?.message,
    "mimimilli.json 2行目: formatVersion 2 には未対応",
  );
  assert.equal((await adapter.getWork(existingWorkId))?.status, "error");
});

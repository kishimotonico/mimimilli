// HTTP routeテストを fixture と real の両 adapter で同じ期待値に通すためのハーネス。
// 同一の論理ライブラリ（作品・タグ・候補フォルダー）を、fixture はシード、real は一時ディレクトリの
// 実ファイル＋scanで用意し、createApp を通した HTTP レスポンスだけを検証する。
import { test } from "node:test";
import { afterAll } from "bun:test";
import { mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { emptyMetaDlsiteState, META_FILE_NAME, type MetaFile } from "@mimimilli/shared";
import type { DataAdapter } from "../../src/adapter/index.ts";
import { createApp } from "./testApp.ts";
import {
  createFixtureAdapter,
  type FixtureAdapterOptions,
  type FixtureSeedWork,
} from "../../src/adapters/fixture/index.ts";
import { fixtureCoverFromColumns } from "../../src/adapters/fixture/coverDto.ts";
import type { RealAdapterOptions } from "../../src/adapters/real/index.ts";
import { writeMetaFile } from "../../src/adapters/real/meta.ts";
import { configureRoot } from "./rootFolder.ts";
import { nts } from "./tag.ts";
import { createTestRealAdapter } from "./realAdapter.ts";
import { writeSampleCover, writeWav } from "./sampleLibrary.ts";
import { collectErrors, makeTestDirectory } from "./testDirectory.ts";
import { runScan } from "./scanLibrary.ts";

export type AdapterKind = "fixture" | "real";
export const ADAPTER_KINDS: readonly AdapterKind[] = ["fixture", "real"];

export interface ContractWork {
  key: string;
  title?: string;
  tags?: string[];
  /** true なら表示可能なカバー（writeSampleCover と同じ 6x4 の JPEG）を持つ */
  cover?: boolean;
  /** 指定すると、DLsite の内容を適用済み（applied）の状態で持つ */
  dlsiteApplied?: { rjCode: string; appliedTags: string[] };
  /** true なら行方不明（missing）。real は登録したあとフォルダーを消して scan し直す */
  missing?: boolean;
}

const CONTRACT_COVER_FILE = "cover.jpg";
const CONTRACT_COVER_DIMENSIONS = { width: 6, height: 4 };

export interface ContractLibrary {
  works: ContractWork[];
  /** root直下に置く未登録の候補フォルダー（音声ファイルを含む）。realで実フォルダーになる */
  candidateFolders?: Array<{ path: string; audioFiles: string[] }>;
  /** fixture側の追加オプション（シナリオ等）。worksは指定できない */
  fixture?: Omit<FixtureAdapterOptions, "works">;
  /** createApp へ渡すオプション（メディア配信のチャンク上限など） */
  app?: Omit<Parameters<typeof createApp>[1], "timeZone">;
  /** real側の追加オプション（DLsiteの通信モック等） */
  real?: Omit<RealAdapterOptions, "database" | "dlsiteCache">;
}

export interface ContractHarness {
  kind: AdapterKind;
  adapter: DataAdapter;
  app: ReturnType<typeof createApp>;
  workId(key: string): string;
  request(path: string, init?: RequestInit): Promise<Response>;
  json<T = any>(path: string, init?: RequestInit): Promise<{ status: number; body: T }>;
  send<T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }>;
}

export const SEED_ADDED_AT = new Date().toISOString();

/** keyから決まる、real/fixtureで共通の作品ID（UUID形式） */
export function contractWorkId(key: string): string {
  const hex = Buffer.from(key).toString("hex").padStart(12, "0").slice(-12);
  return `00000000-0000-4000-8000-${hex}`;
}

function fixtureSeedWork(work: ContractWork): FixtureSeedWork {
  const id = contractWorkId(work.key);
  const title = work.title ?? work.key;
  return {
    id,
    title,
    cover: work.cover
      ? fixtureCoverFromColumns(
          { id, title },
          { image: CONTRACT_COVER_FILE, dimensions: CONTRACT_COVER_DIMENSIONS },
        )
      : null,
    status: work.missing ? "missing" : "ok",
    physicalPath: `/library/${work.key}`,
    metaPath: `/library/${work.key}/${META_FILE_NAME}`,
    totalDurationSec: 1,
    addedAt: SEED_ADDED_AT,
    errorMessage: null,
    urls: [],
    tags: nts(work.tags ?? []),
    trackCount: 1,
    bookmarked: false,
    lastPlayedAt: null,
    lastCompletedAt: null,
    dlsite: {
      ...contractMetaDlsite(work),
      lastAttemptAt: null,
      error: null,
      errorKind: null,
    },
  };
}

function contractMetaDlsite(work: ContractWork): MetaFile["dlsite"] {
  if (!work.dlsiteApplied) return emptyMetaDlsiteState();
  return {
    rjCode: work.dlsiteApplied.rjCode,
    status: "applied",
    appliedTags: nts(work.dlsiteApplied.appliedTags),
  };
}

function writeRealWork(root: string, work: ContractWork): void {
  const trackId = crypto.randomUUID();
  const variantId = crypto.randomUUID();
  const file = "track.wav";
  const directory = join(root, work.key);
  mkdirSync(directory, { recursive: true });
  writeWav(join(directory, file), 1);
  if (work.cover) {
    const coverPath = join(directory, CONTRACT_COVER_FILE);
    writeSampleCover(coverPath);
    // ミリ秒未満の端数を持つ mtime。版が double を丸めずに導かれることを縛る
    utimesSync(coverPath, 1_790_000_000.123_456_7, 1_790_000_000.123_456_7);
  }
  const meta: MetaFile = {
    formatVersion: 1,
    id: contractWorkId(work.key),
    title: work.title ?? work.key,
    urls: [],
    tags: nts(work.tags ?? []),
    coverImage: work.cover ? CONTRACT_COVER_FILE : null,
    variants: [
      {
        id: variantId,
        name: "default",
        tracks: [{ id: trackId, title: file, file }],
      },
    ],
    defaultVariantId: variantId,
    dlsite: contractMetaDlsite(work),
  };
  writeMetaFile(join(directory, META_FILE_NAME), meta);
}

function wrap(
  kind: AdapterKind,
  adapter: DataAdapter,
  app: ReturnType<typeof createApp>,
): ContractHarness {
  const request = async (path: string, init?: RequestInit) => app.request(path, init);
  const json = async (path: string, init?: RequestInit) => {
    const res = await request(path, init);
    const text = await res.text();
    return {
      status: res.status,
      body: text === "" ? undefined : JSON.parse(text),
    };
  };
  return {
    kind,
    adapter,
    app,
    workId: contractWorkId,
    request,
    json,
    send: (method, path, body) =>
      json(path, {
        method,
        ...(body === undefined
          ? {}
          : {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }),
      }),
  };
}

interface BuiltHarness {
  harness: ContractHarness;
  dispose(): Promise<void>;
}

async function build(kind: AdapterKind, library: ContractLibrary): Promise<BuiltHarness> {
  if (kind === "fixture") {
    const adapter = createFixtureAdapter({
      ...library.fixture,
      works: library.works.map(fixtureSeedWork),
    });
    await runScan(adapter);
    const app = createApp(adapter, { timeZone: "UTC", ...library.app });
    return { harness: wrap(kind, adapter, app), dispose: () => app.shutdown() };
  }

  const directory = makeTestDirectory("contract", { manual: true });
  try {
    const root = join(directory.path, "library");
    mkdirSync(root, { recursive: true });
    for (const work of library.works) writeRealWork(root, work);
    for (const folder of library.candidateFolders ?? []) {
      const dir = join(root, folder.path);
      mkdirSync(dir, { recursive: true });
      for (const file of folder.audioFiles) writeFileSync(join(dir, file), Buffer.alloc(16));
    }
    const adapter = directory.own(
      createTestRealAdapter({ ...library.real, database: { kind: "memory" } }),
    );
    await configureRoot(adapter, root);
    await runScan(adapter);
    const missing = library.works.filter((work) => work.missing);
    if (missing.length > 0) {
      for (const work of missing) rmSync(join(root, work.key), { recursive: true });
      await runScan(adapter);
    }
    const app = createApp(adapter, { timeZone: "UTC", ...library.app });
    return {
      harness: wrap(kind, adapter, app),
      dispose: async () => {
        const errors: unknown[] = [];
        for (const step of [() => app.shutdown(), () => directory.cleanup()]) {
          try {
            await step();
          } catch (error) {
            errors.push(error);
          }
        }
        if (errors.length > 0) throw collectErrors(errors, "harness の後始末に失敗");
      },
    };
  } catch (error) {
    const errors: unknown[] = [error];
    try {
      await directory.cleanup();
    } catch (cleanupError) {
      errors.push(cleanupError);
    }
    throw collectErrors(errors, "harness の構築と後始末に失敗");
  }
}

/** shared のテストのタイムアウト。構築（DB・マイグレーション・seed）は、それを使うテストが選ばれたときだけ最初のテスト内で走る */
export const SHARED_BUILD_TIMEOUT_MS = 120_000;

export interface ContractOptions {
  kinds?: readonly AdapterKind[];
  /** true なら全ケースで1つのハーネスを共有する。作品を変更せず、ケース間で干渉しない操作（専用スマートフォルダーの作成など）だけを行うケース用。既定はケースごとに作り直す */
  shared?: boolean;
}

/**
 * ライブラリ定義から、両adapter向けのテスト登録関数を返す。
 * `contract(name, run)` は adapter ごとに `name (kind)` のテストを登録する。`shared` のときは全ケースで1つのハーネスを共有し、最初に実行されたテストが構築する。
 */
export function defineContract(library: ContractLibrary, defaults: ContractOptions = {}) {
  const sharedBuilt = new Map<AdapterKind, Promise<BuiltHarness>>();

  afterAll(async () => {
    const errors: unknown[] = [];
    for (const built of sharedBuilt.values()) {
      try {
        await (await built.catch(() => undefined))?.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length > 0) {
      const error = collectErrors(errors, "shared harness の dispose に失敗");
      queueMicrotask(() => {
        throw error;
      });
    }
  });

  const sharedHarness = (kind: AdapterKind): Promise<BuiltHarness> => {
    let built = sharedBuilt.get(kind);
    if (!built) {
      built = build(kind, library);
      sharedBuilt.set(kind, built);
    }
    return built;
  };

  return function contract(
    name: string,
    run: (harness: ContractHarness) => Promise<void>,
    options: ContractOptions = {},
  ): void {
    const { kinds = ADAPTER_KINDS, shared = false } = {
      ...defaults,
      ...options,
    };
    for (const kind of kinds) {
      if (shared) {
        test(`${name} (${kind})`, { timeout: SHARED_BUILD_TIMEOUT_MS }, async () => {
          await run((await sharedHarness(kind)).harness);
        });
        continue;
      }
      test(`${name} (${kind})`, async () => {
        const built = await build(kind, library);
        try {
          await run(built.harness);
        } finally {
          await built.dispose();
        }
      });
    }
  };
}

/** key `${prefix}-0000` 形式の作品を count 件作る */
export function numberedWorks(count: number, tags: string[] = []): ContractWork[] {
  return Array.from({ length: count }, (_, index) => ({
    key: `work-${String(index).padStart(4, "0")}`,
    title: `作品 work-${String(index).padStart(4, "0")}`,
    tags,
  }));
}

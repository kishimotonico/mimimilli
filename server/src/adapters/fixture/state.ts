import { createHash } from "node:crypto";
import {
  DEFAULT_TAG_PREFIXES,
  canonicalDlsiteProductCode,
  dlsiteProductSummaryOf,
  projectDlsiteState,
  toDlsiteLinkageStatus,
  workPlacementOf,
} from "@mimimilli/shared";
import type {
  DlsiteWorkInfo,
  Playlist,
  PlaylistItem,
  SmartFolder,
  DataIntegrityWarning,
  DlsiteCoverSkipReason,
  DlsiteProductSummary,
  InvalidMetaFile,
  MetaDlsiteState,
  Resume,
  ScanCandidateFolder,
  UpdatedWork,
  IdentityConflict,
  TagPrefix,
  WorkSummary,
  WorkspacePath,
} from "@mimimilli/shared";
import {
  SEED_VARIANT_SPECS,
  fixtureCoverColumnsForWork,
  fixtureCoverFromColumns,
  type FixtureCoverColumns,
  type FixtureDlsiteFailure,
  type FixtureDlsiteFetched,
  type FixtureWorkRecord,
  type SeedVariantSpec,
} from "./data.ts";
import {
  dlsiteFetchStateOfProductResolution,
  dlsiteInfoRevision,
  dlsiteParseErrorResult,
  resolveDlsiteCacheHead,
  usableDlsiteOf,
  type DlsiteProductResolution,
} from "../../core/dlsiteCacheResolution.ts";
import { initialSmartFolders } from "../../core/smartFolderInitialRows.ts";
import { requireConfiguredRoot } from "../../core/rootFolder.ts";
import { createFixtureScenario, type FixtureRootReconfiguration } from "./scenarios.ts";

const EMPTY_META_DLSITE_STATE: MetaDlsiteState = { rjCode: null, status: "none", appliedTags: [] };

/** 作品1件ぶんの安定したvariant/track ID（呼び出しをまたいで同一IDを保つ） */
export interface PlaybackIds {
  variants: Array<{ id: string; trackIds: string[] }>;
}

export function requireFixtureRoot(state: FixtureState): string {
  return requireConfiguredRoot(state.rootFolder);
}

/** fixtureのパーサー版。realと違い、取得ごとの記録も差し替えもない固定値 */
const FIXTURE_DLSITE_PARSER_VERSION = 1;

export interface FixtureDlsiteCover {
  body: Uint8Array;
  contentType: string;
  fetchedAt: number;
}

export interface FixtureState {
  rootFolder: string | null;
  lastScanTime: string | null;
  /** 永続化された再設定状態（realのuser DB app_settings.root_reconfiguration相当）。null は通常運用 */
  rootReconfiguration: FixtureRootReconfiguration | null;
  /** 直近の再設定が完了した時刻（realのapp_settings.root_reconfiguration_completed_at相当）。
   *  一度も完了していなければnull。 */
  rootReconfigurationCompletedAt: string | null;
  /** DLsite合成状態（dlsite）を含まない作品レコード。正本は works・dlsiteLinkages・
   *  dlsiteFetchFailures・dlsiteFetched で、合成済みのAPI向け状態はどこにも保存しない。 */
  works: FixtureWorkRecord[];
  /** rootの配下にないためcatalog相当の works から外した作品。物理ファイルの代わりで、user状態ごと保持する */
  detachedWorks: FixtureWorkRecord[];
  /** workIdごとのDLsite連携分類（meta linkage相当）。realのmimimilli.json.dlsiteに対応する。 */
  dlsiteLinkages: Map<string, MetaDlsiteState>;
  /** rjCodeごとの取得失敗の記録（realのdlsite_fetch_failures相当）。 */
  dlsiteFetchFailures: Map<string, FixtureDlsiteFailure>;
  /** rjCodeごとの取得済み情報（realのdlsite_html_snapshotsと解析結果相当）。 */
  dlsiteFetched: Map<string, FixtureDlsiteFetched>;
  /** カバーキャッシュのキーごとのカバー画像（realのdlsite_cover_entries相当）。 */
  dlsiteCovers: Map<string, FixtureDlsiteCover>;
  /** カバーキャッシュのキーごとの取得失敗の記録の期限（realのdlsite_cover_failures相当）。 */
  dlsiteCoverFailures: Map<string, number>;
  /** 編集用カバー列（表示用 cover と独立。unmeasured を表現する） */
  coverColumns: Map<string, FixtureCoverColumns>;
  tagPrefixes: TagPrefix[];
  /** 位置の昇順 */
  smartFolders: SmartFolder[];
  /** 配列の順は意味を持たない。並びは position */
  playlists: Playlist[];
  /** プレイリストごとの項目。配列の順が並び */
  playlistItems: Map<string, PlaylistItem[]>;
  /** 作品ごとのレジューム位置 */
  resumes: Map<string, Resume>;
  /** 作品ごとの、続きからを最後に決めた出来事の時刻（real の resume_recorded_at） */
  resumeRecordedAt: Map<string, string>;
  playbackIds: Map<string, PlaybackIds>;
  variantSpecs: Map<string, SeedVariantSpec[]>;
  /** scan() が insertedWorkIds として返す、未取り込みの新規作品ID（シナリオ "new-work" 用） */
  scanInsertedWorkIds: string[];
  /** scan() が updatedWorks として返す、変化のあった既存作品 */
  scanUpdatedWorks: UpdatedWork[];
  scanNewlyMissingWorkIds: string[];
  scanUnreadablePaths: WorkspacePath[];
  /** シナリオが指定するスキャン結果（新規・更新・行方不明・読めないパス・データ不整合）を返し終えたか。返すのは最初のスキャンだけ */
  scanScenarioDelivered: boolean;
  /** 永続化された候補除外パス */
  scanCandidateExclusions: string[];
  identityConflicts: IdentityConflict[];
  /** scan() が見つける候補。rootを変えても変わらない（fixtureには物理FSがない） */
  scanCandidatePool: ScanCandidateFolder[];
  invalidMetaFiles: InvalidMetaFile[];
  /** listSummaries でタグ等の不整合により除外した作品の報告 */
  dataIntegrityWarning: DataIntegrityWarning | undefined;
  dataIntegrityTitles: Record<string, string>;
  /** 編集 snapshot の CAS トークン（ファイルが無い fixture 用） */
  sourceRevisions: Map<string, string>;
  sourceRevisionSeq: number;
}

/** workIdのDLsite連携分類。未登録はnone。 */
export function dlsiteLinkageOf(state: FixtureState, workId: string): MetaDlsiteState {
  return state.dlsiteLinkages.get(workId) ?? EMPTY_META_DLSITE_STATE;
}

export function setDlsiteLinkage(
  state: FixtureState,
  workId: string,
  linkage: MetaDlsiteState,
): void {
  state.dlsiteLinkages.set(workId, linkage);
}

/** 登録解除。works からidが一致するレコードを取り除き、dlsiteLinkagesの対応エントリとプレイリストの項目も消す。 */
export function removeWorks(state: FixtureState, ids: ReadonlySet<string>): void {
  if (ids.size === 0) return;
  state.works = state.works.filter((work) => !ids.has(work.id));
  for (const id of ids) state.dlsiteLinkages.delete(id);
  for (const [playlistId, items] of state.playlistItems) {
    state.playlistItems.set(
      playlistId,
      items.filter((item) => !ids.has(item.ref.workId)),
    );
  }
}

/** 作品に紐づく状態（DLsite連携・バージョン定義・明示カバー列）を別idへ複製する。 */
export function copyWorkState(state: FixtureState, fromId: string, toId: string): void {
  setDlsiteLinkage(state, toId, dlsiteLinkageOf(state, fromId));
  const variants = state.variantSpecs.get(fromId);
  if (variants) state.variantSpecs.set(toId, variants);
  const cover = state.coverColumns.get(fromId);
  if (cover) state.coverColumns.set(toId, cover);
}

/** rjCodeに対応するDLsite取得キャッシュの解決結果。2つの記録を core の規則で解決する */
export function fixtureDlsiteProductResolution(
  state: FixtureState,
  rjCode: string,
): DlsiteProductResolution {
  const key = canonicalDlsiteProductCode(rjCode);
  const fetched = state.dlsiteFetched.get(key);
  const head = resolveDlsiteCacheHead(
    {
      failure: state.dlsiteFetchFailures.get(key) ?? null,
      snapshot: fetched
        ? {
            kind: "html",
            outcome: fetched.info ? "ok" : "parse_error",
            fetchedAt: fetched.fetchedAt,
            expiresAt: fetched.expiresAt,
          }
        : null,
    },
    Date.now(),
  );
  if (head.kind !== "html") return head;
  if (!fetched) throw new Error(`fixtureのDLsite取得済み情報がありません: ${key}`);
  return {
    ...head,
    revision: dlsiteInfoRevision(head.fetchedAt, FIXTURE_DLSITE_PARSER_VERSION),
    result: fetched.info ? { ok: true, info: fetched.info } : dlsiteParseErrorResult(key),
  };
}

/** 追加・適用で使えるDLsite情報。TTL内で取得済みのときだけ情報と版を返す */
export function fixtureUsableDlsite(
  state: FixtureState,
  rjCode: string,
): { info: DlsiteWorkInfo; revision: string } | null {
  return usableDlsiteOf(fixtureDlsiteProductResolution(state, rjCode));
}

/** RJコードのDLsite取得状態の表示用の要約。スキャン候補と取得ジョブの終端が同じ規則で導く */
export function fixtureDlsiteSummary(
  state: FixtureState,
  rjCode: string | null,
): DlsiteProductSummary {
  if (!rjCode) return { state: "none" };
  const resolution = fixtureDlsiteProductResolution(state, rjCode);
  const fetchState = dlsiteFetchStateOfProductResolution(resolution);
  if (fetchState !== "fetched") return { state: fetchState };
  if (resolution.kind !== "html" || !resolution.result.ok) return { state: "failed" };
  return dlsiteProductSummaryOf(resolution.result.info, (coverUrl) => {
    const key = fixtureDlsiteCoverKey(coverUrl);
    const cover = state.dlsiteCovers.get(key);
    return {
      cached: cover ? { key, version: cover.fetchedAt } : null,
      failed: (state.dlsiteCoverFailures.get(key) ?? 0) > Date.now(),
    };
  });
}

export function fixtureDlsiteCoverKey(coverUrl: string): string {
  return createHash("sha256").update(coverUrl).digest("hex");
}

/** 選んだカバーを適用できない理由。適用できる・カバーが無いときは null。fixtureのカバーは常に画像として読める */
export function fixtureCoverSkipReason(
  state: FixtureState,
  coverUrl: string | null,
): DlsiteCoverSkipReason | null {
  if (coverUrl === null) return null;
  return state.dlsiteCovers.has(fixtureDlsiteCoverKey(coverUrl)) ? null : "not_cached";
}

/** 適用できるカバーがキャッシュにあるか。DLsiteへは取りに行かない */
export function fixtureDlsiteCoverCached(state: FixtureState, coverUrl: string | null): boolean {
  return coverUrl !== null && fixtureCoverSkipReason(state, coverUrl) === null;
}

/** キャッシュ済みのカバーを作品のカバーにして、適用できなかった理由を返す。適用した・カバーが無いときは null */
export function applyFixtureCachedCover(
  state: FixtureState,
  work: FixtureWorkRecord,
  coverUrl: string | null,
): DlsiteCoverSkipReason | null {
  if (coverUrl === null) return null;
  const skipped = fixtureCoverSkipReason(state, coverUrl);
  if (skipped) return skipped;
  const columns: FixtureCoverColumns = {
    image: coverUrl,
    dimensions: work.cover?.dimensions ?? { width: 900, height: 900 },
  };
  state.coverColumns.set(work.id, columns);
  work.cover = fixtureCoverFromColumns(work, columns);
  return null;
}

/** 作品レコードとlinkage・取得キャッシュから、API向けの合成済みWorkSummaryを読み出し時に組み立てる。
 *  合成結果はどこにも保存しない。 */
export function composeWork(state: FixtureState, record: FixtureWorkRecord): WorkSummary {
  const { metaPath, ...summary } = record;
  const linkage = dlsiteLinkageOf(state, record.id);
  return {
    ...summary,
    placementKind: workPlacementOf(metaPath).kind,
    dlsite: projectDlsiteState(
      linkage,
      linkage.rjCode ? fixtureDlsiteProductResolution(state, linkage.rjCode) : null,
    ),
  };
}

export function composeWorks(state: FixtureState): WorkSummary[] {
  return state.works.map((record) => composeWork(state, record));
}

/** 契約テスト用の作品。fixture の作品レコードと同じく metaPath を持つ */
export type FixtureSeedWork = Omit<WorkSummary, "placementKind"> & { metaPath: string };

export interface FixtureAdapterOptions {
  /** データシナリオ（省略時 "default"）。不明なIDはエラー */
  scenario?: string;
  /** 再設定の構築段階1ステップあたりの待ち時間。再設定中の状態と進捗を観測できるよう既定では長めにする */
  rootRebuildStepMs?: number;
  /** DLsite取得1コードあたりの待ち時間。取得ジョブの進行を観測できるようにする（既定0）。 */
  dlsiteFetchDelayMs?: number;
  /** 契約テスト用に差し替える作品一覧。省略時はscenarioのseedを使う。dlsiteはrjCode/status/appliedTags
   *  （linkage相当）だけを取り出して使い、lastAttemptAt/error/errorKindは読まない。 */
  works?: FixtureSeedWork[];
  /** works差し替え時に、rjCodeごとのDLsite取得キャッシュ相当を明示的に与える（省略時は空）。 */
  dlsiteFetchFailures?: ReadonlyArray<{ rjCode: string; resolution: FixtureDlsiteFailure }>;
  /** works差し替え時に、rjCodeごとの取得済み情報（info が null なら parse_error）を明示的に与える（省略時は空）。 */
  dlsiteFetched?: ReadonlyArray<{ rjCode: string; fetched: FixtureDlsiteFetched }>;
  /** 作品IDごとのバージョン定義（meta の variants に相当）。シードの定義に上書きで足す */
  variantSpecs?: Readonly<Record<string, SeedVariantSpec[]>>;
  /** works差し替え時に、ID重複の診断を明示的に与える（省略時はシナリオ既定） */
  identityConflicts?: IdentityConflict[];
}

export function createInitialState(options: FixtureAdapterOptions): FixtureState {
  const now = new Date().toISOString();
  const scenario = createFixtureScenario(options.scenario, now);
  let works: FixtureWorkRecord[];
  let detachedWorks: FixtureWorkRecord[];
  let dlsiteLinkages: Map<string, MetaDlsiteState>;
  let dlsiteFetchFailures: Map<string, FixtureDlsiteFailure>;
  if (options.works) {
    works = options.works.map(({ dlsite: _dlsite, ...record }) => record);
    detachedWorks = [];
    dlsiteLinkages = new Map(
      options.works.map((work) => [
        work.id,
        {
          rjCode: work.dlsite.rjCode,
          status: toDlsiteLinkageStatus(work.dlsite.status),
          appliedTags: work.dlsite.appliedTags,
        },
      ]),
    );
    dlsiteFetchFailures = new Map(
      (options.dlsiteFetchFailures ?? []).map((entry) => [
        canonicalDlsiteProductCode(entry.rjCode),
        entry.resolution,
      ]),
    );
  } else {
    works = scenario.works;
    detachedWorks = scenario.detachedWorks;
    dlsiteLinkages = scenario.dlsiteLinkages;
    dlsiteFetchFailures = scenario.dlsiteFetchFailures;
  }

  const coverColumns = new Map<string, FixtureCoverColumns>();
  for (const work of [...works, ...detachedWorks]) {
    coverColumns.set(work.id, fixtureCoverColumnsForWork(work));
  }
  return {
    rootFolder: scenario.rootFolder,
    lastScanTime: scenario.lastScanTime,
    rootReconfiguration: scenario.rootReconfiguration,
    rootReconfigurationCompletedAt: null,
    works,
    detachedWorks,
    dlsiteLinkages,
    dlsiteFetchFailures,
    dlsiteFetched: options.works
      ? new Map(
          (options.dlsiteFetched ?? []).map((entry) => [
            canonicalDlsiteProductCode(entry.rjCode),
            entry.fetched,
          ]),
        )
      : new Map(scenario.dlsiteFetched),
    dlsiteCovers: new Map(),
    dlsiteCoverFailures: new Map(),
    coverColumns,
    tagPrefixes: DEFAULT_TAG_PREFIXES.map((def) => ({ ...def })),
    smartFolders: initialSmartFolders(new Set(), false, now).map((folder, position) => ({
      ...folder,
      position,
    })),
    playlists: [],
    playlistItems: new Map(),
    resumes: new Map(),
    resumeRecordedAt: new Map(),
    playbackIds: new Map(),
    variantSpecs: new Map(Object.entries({ ...SEED_VARIANT_SPECS, ...options.variantSpecs })),
    scanInsertedWorkIds: scenario.scanInsertedWorkIds,
    scanUpdatedWorks: scenario.scanUpdatedWorks,
    scanNewlyMissingWorkIds: scenario.scanNewlyMissingWorkIds,
    scanUnreadablePaths: scenario.scanUnreadablePaths,
    scanScenarioDelivered: false,
    scanCandidateExclusions: [],
    identityConflicts: options.identityConflicts ?? scenario.identityConflicts,
    scanCandidatePool: scenario.scanCandidates,
    invalidMetaFiles: scenario.invalidMetaFiles,
    dataIntegrityWarning: scenario.dataIntegrityWarning,
    dataIntegrityTitles: scenario.dataIntegrityTitles ?? {},
    sourceRevisions: new Map([...works, ...detachedWorks].map((work) => [work.id, "fixture"])),
    sourceRevisionSeq: 0,
  };
}

export function coverColumnsOf(state: FixtureState, workId: string): FixtureCoverColumns {
  return state.coverColumns.get(workId) ?? { image: null, dimensions: null };
}

/** state を options で作り直した初期状態へ書き戻す（同一オブジェクト参照を保つ）。 */
export function resetState(state: FixtureState, options: FixtureAdapterOptions): void {
  Object.assign(state, createInitialState(options));
}

import { readFileSync } from "node:fs";
import type {
  IdentityConflict,
  InvalidMetaFile,
  WorkRecord,
  WorkspacePath,
} from "@mimimilli/shared";
import { refreshIntegrity } from "./catalogIntegrity.ts";
import type { Db } from "./db.ts";
import type { CatalogWorkRepository } from "./catalogWorkRepository.ts";
import type { UserWorkStateRepository } from "./userWorkStateRepository.ts";
import type { CoverColumns } from "./workRowMapping.ts";
import { computeSourceRevision, type WorkRevisions } from "./fingerprint.ts";

interface UpsertItem {
  work: WorkRecord;
  revisions: WorkRevisions;
  cover: CoverColumns;
  metaPath: string;
}

interface WorkError {
  id: string;
  physicalPath: string;
  metaPath: string;
  message: string;
}

/** scan中はcatalogへ書かず、完成した世代だけを最後に公開する。 */
export class ScanUpsertBatch {
  private readonly queue: UpsertItem[] = [];
  private readonly errors: WorkError[] = [];
  private readonly db: Db;
  private readonly catalog: CatalogWorkRepository;
  private readonly user: UserWorkStateRepository;
  private readonly checkAbort: () => void;

  constructor(
    db: Db,
    catalog: CatalogWorkRepository,
    user: UserWorkStateRepository,
    checkAbort: () => void = () => {},
  ) {
    this.db = db;
    this.catalog = catalog;
    this.user = user;
    this.checkAbort = checkAbort;
  }

  add(work: WorkRecord, revisions: WorkRevisions, cover: CoverColumns, metaPath: string): void {
    this.queue.push({ work, revisions, cover, metaPath });
  }

  addError(id: string, physicalPath: string, metaPath: string, message: string): void {
    this.errors.push({ id, physicalPath, metaPath, message });
  }

  /** staging後にmimimilli.jsonが変わった作品は今回の世代から除外する。 */
  discardChangedSources(): string[] {
    const changed: string[] = [];
    const retained = this.queue.filter((item) => {
      try {
        if (computeSourceRevision(readFileSync(item.metaPath)) === item.revisions.sourceRevision) {
          return true;
        }
      } catch {
        // 消失・読取失敗も今回の投影対象から外し、旧世代を残す。
      }
      changed.push(item.work.id);
      return false;
    });
    this.queue.length = 0;
    this.queue.push(...retained);
    return changed;
  }

  /** missingIds は、同じトランザクションで missing にする作品 */
  publishWork(missingIds: string[] = []): string[] {
    const changed = this.discardChangedSources();
    this.checkAbort();
    this.db.userTransaction(() => {
      for (const item of this.queue) this.user.upsertWorkUserState(item.work);
    });
    this.checkAbort();
    this.db.transaction(() => {
      this.checkAbort();
      for (const item of this.queue) {
        this.catalog.upsertWorkCatalog(item.work, {
          metaPath: item.metaPath,
          revisions: item.revisions,
          cover: item.cover,
        });
      }
      for (const error of this.errors) {
        this.catalog.markWorkError(error.id, error.physicalPath, error.metaPath, error.message);
      }
      this.catalog.markWorksMissing(missingIds);
      refreshIntegrity(this.db, [
        ...this.queue.map((item) => item.work.id),
        ...this.errors.map((error) => error.id),
        ...missingIds,
      ]);
    });
    return changed;
  }

  publishScanGeneration(input: {
    seenIds: string[];
    unverifiedIds: string[];
    missingIds: string[];
    identityConflicts: IdentityConflict[];
    invalidMetaFiles: InvalidMetaFile[];
    unreadablePaths: WorkspacePath[];
  }): void {
    this.checkAbort();
    this.db.userTransaction(() => {
      for (const item of this.queue) this.user.upsertWorkUserState(item.work);
    });
    this.checkAbort();
    this.db.transaction(() => {
      this.checkAbort();
      for (const item of this.queue) {
        this.catalog.upsertWorkCatalog(item.work, {
          metaPath: item.metaPath,
          revisions: item.revisions,
          cover: item.cover,
        });
      }
      for (const error of this.errors) {
        this.catalog.markWorkError(error.id, error.physicalPath, error.metaPath, error.message);
      }
      this.catalog.replaceIdentityConflicts(input.identityConflicts);
      this.catalog.replaceInvalidMetaFiles(input.invalidMetaFiles);
      this.catalog.replaceUnreadablePaths(input.unreadablePaths);
      this.catalog.applyScanVerdict(input);
      refreshIntegrity(this.db);
    });
  }
}

import {
  scanConflictResponseSchema,
  type ApiError,
  type ScanConflictResponse,
  type ScanJobSnapshot,
} from "@mimimilli/shared";
/**
 * 呼び出し側が条件として扱えるドメインエラー。HTTP への写像は app.ts の onError だけが持ち、
 * ステータスは code から決まる（lib/httpError.ts の STATUS_BY_CODE）
 */
export abstract class DomainError extends Error {
  abstract readonly code: ApiError["error"]["code"];

  constructor(message?: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }

  responseBody(): ApiError {
    return { error: { code: this.code, message: this.message } };
  }

  /** onError のログに足す情報 */
  logContext(): Record<string, unknown> {
    return {};
  }
}

/** Workは存在するが、resumeのPlaylist/Track所属またはoffsetが不正。 */
export class InvalidResumeError extends DomainError {
  readonly code = "invalid_request";
}

/** 前提条件（ルートフォルダー未設定等）を満たしていない操作 */
export class NotConfiguredError extends DomainError {
  readonly code = "conflict";
}

/** root再設定中・失敗中のため通常操作を受け付けない（ADR-0029） */
export class RootReconfiguringError extends DomainError {
  readonly code = "root_reconfiguring";

  constructor() {
    super("ルートフォルダーの再設定中のため、この操作はできません");
  }
}

/** ルートフォルダーとして指定されたパスが存在しない、またはディレクトリではない */
export class InvalidRootFolderError extends DomainError {
  readonly code = "invalid_request";
}

/** DLsiteカバーを作品フォルダーへ保存できなかった。 */
export class CoverSaveError extends DomainError {
  readonly code = "error";

  constructor(options?: ErrorOptions) {
    super("DLsiteカバーの保存に失敗しました", options);
  }
}

export interface UnreadableSmartFolderRow {
  id: string;
  name: string;
  problems: Array<{ column: string; reason: string }>;
}

/** 保存済みのスマートフォルダーの行が、保存と同じ検証を通らない。HTTP は 500 internal で、本文に行の ID・理由・直し方を出す。
 *  ユーザー向けの文言には総称を出さず、行を名前と ID で呼ぶ */
export class UnreadableSmartFolderError extends DomainError {
  readonly code = "internal";
  readonly rows: UnreadableSmartFolderRow[];
  readonly dbPath: string;

  constructor(rows: UnreadableSmartFolderRow[], dbPath: string) {
    super(unreadableSmartFolderMessage(rows, dbPath));
    this.rows = rows;
    this.dbPath = dbPath;
  }

  override logContext(): Record<string, unknown> {
    return { rows: this.rows, dbPath: this.dbPath };
  }
}

/** シェルでも SQL でも壊れない形で ID を指す。安全な文字だけの ID はそのまま、それ以外は16進のリテラルにする */
function idCondition(id: string): string {
  if (/^[A-Za-z0-9_-]+$/.test(id)) return `id = '${id}'`;
  return `id = CAST(x'${Buffer.from(id, "utf8").toString("hex")}' AS TEXT)`;
}

function unreadableSmartFolderMessage(rows: UnreadableSmartFolderRow[], dbPath: string): string {
  const lines = rows.map((row) => {
    const reasons = row.problems.map((p) => `${p.column}: ${p.reason}`).join(" / ");
    const sql = `DELETE FROM smart_folders WHERE ${idCondition(row.id)}`;
    return `「${row.name}」（ID: ${row.id}）を読めません。${reasons}\n  sqlite3 "${dbPath}" "${sql}"`;
  });
  return `保存済みの行を読めないため、ライブラリを開けません。次のコマンドで削除してください（「すべて」は削除しても次の起動で作り直されます）。\n${lines.join("\n")}`;
}

export class SourceChangedError extends DomainError {
  readonly code = "source_changed";

  constructor() {
    super("作品データが外部で変更されました。再読み込みしてからやり直してください");
  }
}

export const SOURCE_FILE_MISSING_MESSAGE = "作品情報ファイルが見つかりません。";
export const SOURCE_FILE_BROKEN_MESSAGE =
  "作品情報ファイルが壊れています。表示は前回スキャン時点の内容です。";
export const SOURCE_FORMAT_UNSUPPORTED_MESSAGE = "この作品情報の形式には未対応です。";
export const SOURCE_IDENTITY_MISMATCH_MESSAGE =
  "作品情報の識別子が一致しないため、この操作は適用できません。";
export const SOURCE_LOCATION_MISMATCH_MESSAGE =
  "作品の場所が一致しないため、この操作は適用できません。";

export const SOURCE_RELOAD_FAILED_MESSAGE = "作品を一覧へ反映できませんでした。";

/** 作品情報ファイルを読み直して投影し直しても、保存された値がまだ検証を通らない。 */
export class SourceReloadUnresolvedError extends DomainError {
  readonly code = "reload_unresolved";

  constructor() {
    super("作品情報ファイルを読み直しても、この作品の保存値を直せませんでした。");
  }
}

/** JSON 不正・スキーマ不正・formatVersion 非対応。 */
export class SourceParseError extends DomainError {
  readonly code = "parse_error";
}

/** 作品情報ファイルが無い・identity/location 不一致。 */
export class SourceConflictError extends DomainError {
  readonly code = "conflict";
}

export class CandidatePoolChangedError extends DomainError {
  readonly code = "conflict";

  constructor() {
    super("候補が更新されています。再スキャンして選び直してください");
  }
}

export type WorkRegisterErrorReason =
  | "already_registered"
  | "descendants_registered"
  | "identity_conflict"
  | "invalid_path"
  | "invalid_meta";

export class WorkRegisterError extends DomainError {
  readonly reason: WorkRegisterErrorReason;
  readonly descendantCount?: number;

  constructor(reason: WorkRegisterErrorReason, message: string, descendantCount?: number) {
    super(message);
    this.reason = reason;
    this.descendantCount = descendantCount;
  }

  get code(): ApiError["error"]["code"] {
    return this.reason === "invalid_path" ? "not_found" : "conflict";
  }
}

export function descendantsRegisteredError(count: number): WorkRegisterError {
  return new WorkRegisterError(
    "descendants_registered",
    `配下に登録済み作品が${count}件あります。先に子作品を登録解除してから親を登録してください`,
    count,
  );
}

export function restoreIdentityConflictError(): WorkRegisterError {
  return new WorkRegisterError(
    "identity_conflict",
    "同じ Work ID が別の場所で登録済みです。移動の再接続なら先にスキャンしてください。複製なら Files で「別の作品として取り込む」を使ってください",
  );
}

export class DlsiteRefetchRequiredError extends DomainError {
  readonly code = "dlsite_refetch_required";

  constructor() {
    super("DLsiteの取得結果が古くなりました。もう一度取得してから適用してください");
  }
}

export class DlsiteOfflineError extends DomainError {
  readonly code = "offline";

  constructor() {
    super("DLsiteはオフライン設定のため取得しませんでした");
  }
}

/** スキャンが実行中のため新しく始められない。本文に実行中のジョブを含める */
export class ActiveScanConflictError extends DomainError {
  readonly code = "conflict";
  readonly active: ScanJobSnapshot;

  constructor(active: ScanJobSnapshot) {
    super("スキャンは既に実行中です。完了をお待ちください");
    this.active = active;
  }

  override responseBody(): ScanConflictResponse {
    return scanConflictResponseSchema.parse({
      error: { code: "conflict", message: this.message },
      active: this.active,
    });
  }
}

export class RootReconfigurationInProgressError extends DomainError {
  readonly code = "conflict";

  constructor() {
    super("ルートフォルダーの再設定は既に実行中です。完了をお待ちください");
  }
}

/** 作品情報ファイルの書き込みロックを待っても取れなかった（別の操作が使用中）。応答は固定文言で、ファイル名はログにだけ出す */
export class MetaLockTimeoutError extends DomainError {
  readonly code = "conflict";
  readonly fileName: string;

  constructor(fileName: string) {
    super(
      "作品情報ファイルが別の操作で使用中のため、続けられません。少し待ってからやり直してください",
    );
    this.fileName = fileName;
  }

  override logContext(): Record<string, unknown> {
    return { fileName: this.fileName };
  }
}

/**
 * 登録解除でメタファイルの退避・復元ができない（退避状態の矛盾・ファイル単位の操作の失敗）。
 * 応答の message は固定文言で、パスを含む詳細は detail に持ってログにだけ出す
 */
export class UnregisterStagingConflictError extends DomainError {
  readonly code = "conflict";
  readonly detail: string;

  constructor(message: string, detail: string, options?: ErrorOptions) {
    super(message, options);
    this.detail = detail;
  }

  override logContext(): Record<string, unknown> {
    return { detail: this.detail };
  }
}

// DomainError の各サブクラスが、code に対応するステータスと本文に写ること（onError の1か所）。
import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "./helpers/testApp.ts";
import { createFixtureAdapter } from "../src/adapters/fixture/index.ts";
import { categoryRecords, captureLogs, recordMessage } from "./helpers/logCapture.ts";
import {
  CandidatePoolChangedError,
  CoverSaveError,
  DlsiteOfflineError,
  DlsiteRefetchRequiredError,
  DomainError,
  InvalidResumeError,
  InvalidRootFolderError,
  MetaLockTimeoutError,
  NotConfiguredError,
  RootReconfigurationInProgressError,
  RootReconfiguringError,
  SourceChangedError,
  SourceConflictError,
  SourceParseError,
  SourceReloadUnresolvedError,
  UnreadableSmartFolderError,
  UnregisterStagingConflictError,
  WorkRegisterError,
} from "../src/errors.ts";

const cases: Array<[DomainError, number, string]> = [
  [new InvalidResumeError("範囲外"), 400, "invalid_request"],
  [new NotConfiguredError("未設定"), 409, "conflict"],
  [new RootReconfiguringError(), 409, "root_reconfiguring"],
  [new InvalidRootFolderError("不正"), 400, "invalid_request"],
  [new CoverSaveError(), 502, "error"],
  [new UnreadableSmartFolderError([], "/db"), 500, "internal"],
  [new SourceChangedError(), 409, "source_changed"],
  [new SourceReloadUnresolvedError(), 409, "reload_unresolved"],
  [new SourceParseError("壊れ"), 502, "parse_error"],
  [new SourceConflictError("矛盾"), 409, "conflict"],
  [new CandidatePoolChangedError(), 409, "conflict"],
  [new WorkRegisterError("already_registered", "登録済み"), 409, "conflict"],
  [new WorkRegisterError("descendants_registered", "子あり", 2), 409, "conflict"],
  [new WorkRegisterError("identity_conflict", "ID衝突"), 409, "conflict"],
  [new WorkRegisterError("invalid_meta", "メタ不正"), 409, "conflict"],
  [new WorkRegisterError("invalid_path", "パス不正"), 404, "not_found"],
  [new DlsiteRefetchRequiredError(), 409, "dlsite_refetch_required"],
  [new DlsiteOfflineError(), 503, "offline"],
  [new RootReconfigurationInProgressError(), 409, "conflict"],
  [new MetaLockTimeoutError("mimimilli.json"), 409, "busy"],
  [new UnregisterStagingConflictError("退避できません", "詳細"), 409, "conflict"],
];

for (const [error, status, code] of cases) {
  test(`${error.constructor.name}(${error.message.slice(0, 12)}) は ${status} ${code} に写る`, async () => {
    const adapter = createFixtureAdapter();
    adapter.countMissingWorks = async () => {
      throw error;
    };
    const app = createApp(adapter, { timeZone: "UTC" });

    const res = await app.request("/api/works/missing-count");

    assert.equal(res.status, status);
    assert.deepEqual(await res.json(), { error: { code, message: error.message } });
  });
}

async function logLevelsOf(error: DomainError): Promise<string[]> {
  const adapter = createFixtureAdapter();
  adapter.countMissingWorks = async () => {
    throw error;
  };
  const app = createApp(adapter, { timeZone: "UTC" });
  const levels: string[] = [];
  await captureLogs(
    async (records) => {
      await app.request("/api/works/missing-count");
      levels.push(
        ...categoryRecords(records, "http")
          .filter((record) => recordMessage(record) === "ドメインエラーが発生しました")
          .map((record) => record.level),
      );
    },
    { categories: ["http"] },
  );
  return levels;
}

test("ログの重大度は code が internal のときだけ error で、502 などは warning", async () => {
  assert.deepEqual(await logLevelsOf(new UnreadableSmartFolderError([], "/db")), ["error"]);
  assert.deepEqual(await logLevelsOf(new CoverSaveError()), ["warning"]);
  assert.deepEqual(await logLevelsOf(new SourceParseError("壊れ")), ["warning"]);
  assert.deepEqual(await logLevelsOf(new SourceChangedError()), ["warning"]);
});

test("DomainError の cause は errno つきでログに出る", async () => {
  const adapter = createFixtureAdapter();
  adapter.countMissingWorks = async () => {
    throw new UnregisterStagingConflictError("退避できません", "詳細", {
      cause: Object.assign(new Error("denied"), { code: "EACCES" }),
    });
  };
  const app = createApp(adapter, { timeZone: "UTC" });
  await captureLogs(
    async (records) => {
      await app.request("/api/works/missing-count");
      const record = categoryRecords(records, "http")[0]!;
      assert.equal(record.properties.detail, "詳細");
      assert.match(JSON.stringify(record.properties.cause), /EACCES/);
    },
    { categories: ["http"] },
  );
});

test("DomainError ではない例外は 500 internal で、本文に内部の文言を出さない", async () => {
  const adapter = createFixtureAdapter();
  adapter.countMissingWorks = async () => {
    throw new Error("内部の事情");
  };
  const app = createApp(adapter, { timeZone: "UTC" });

  const res = await app.request("/api/works/missing-count");

  assert.equal(res.status, 500);
  assert.equal((await res.json()).error.code, "internal");
});

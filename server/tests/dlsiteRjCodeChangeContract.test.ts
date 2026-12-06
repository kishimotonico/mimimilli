// RJ コードの変更は適用済みの状態を捨てて一括取得の対象に戻し、同じコードの再送信では保持する。fixture・real 共通。
import assert from "node:assert/strict";
import { DEFAULT_DLSITE_REQUEST_CONFIG } from "../src/adapters/real/dlsiteConfig.ts";
import { defineContract } from "./helpers/contractHarness.ts";
import { fetchDlsiteOfWorks } from "./helpers/dlsiteFetch.ts";
import { htmlResponse, mockDlsiteTransport, sampleWorkHtml } from "./helpers/dlsiteTransport.ts";

const contract = defineContract({
  works: [
    {
      key: "applied",
      dlsiteApplied: { rjCode: "RJ501001", appliedTags: ["genre/旧タグ"] },
    },
  ],
  real: {
    dlsiteRequestConfig: {
      ...DEFAULT_DLSITE_REQUEST_CONFIG,
      requestIntervalMs: 0,
      retryCount: 0,
      maxBackoffMs: 0,
      timeoutMs: 1_000,
    },
    dlsiteSchedulerDependencies: mockDlsiteTransport({
      html: (code) => htmlResponse(sampleWorkHtml(code, { title: `取得 ${code}`, cover: false })),
    }),
  },
});

contract(
  "RJコード変更で旧状態をリセットし一括取得対象に戻す。同じコードでは保持する",
  async (harness) => {
    const { adapter } = harness;
    const workId = harness.workId("applied");
    const revision = async () => (await adapter.getWorkEditSnapshot(workId))!.sourceRevision;

    const before = await adapter.getWork(workId);
    assert.equal(before?.dlsite.status, "applied");
    assert.deepEqual(before?.dlsite.appliedTags, ["genre/旧タグ"]);

    const unchanged = await adapter.updateDlsiteState(workId, {
      sourceRevision: await revision(),
      rjCode: "RJ501001",
    });
    assert.equal(unchanged?.snapshot.dlsite.status, "applied");
    assert.deepEqual(unchanged?.snapshot.dlsite.appliedTags, ["genre/旧タグ"]);

    const updated = await adapter.updateDlsiteState(workId, {
      sourceRevision: await revision(),
      rjCode: "RJ888888",
    });
    assert.equal(updated?.snapshot.dlsite.rjCode, "RJ888888");
    assert.equal(updated?.snapshot.dlsite.status, "none");
    assert.deepEqual(updated?.snapshot.dlsite.appliedTags, []);

    assert.deepEqual(await fetchDlsiteOfWorks(adapter, [workId]), {
      fetched: 1,
      failed: 0,
      skipped: 0,
    });
  },
);

// 作品詳細の tags が正本の並びで返ることを real/fixture 両 adapter で縛る。
// 一覧DTO（WorkListItem）は tags を持たないので対象外。
import assert from "node:assert/strict";
import { defineContract, type ContractHarness } from "./helpers/contractHarness.ts";

const contract = defineContract({
  works: [{ key: "first", tags: ["bbb", "aaa"] }, { key: "target" }],
});

async function detailTags(harness: ContractHarness): Promise<string[]> {
  const { status, body } = await harness.json(`/api/works/${harness.workId("target")}`);
  assert.equal(status, 200);
  return body.tags;
}

async function exportTags(harness: ContractHarness): Promise<string[]> {
  const { status, body } = await harness.send("POST", "/api/export");
  assert.equal(status, 200);
  const exported = JSON.parse(body.data) as { works: Array<{ id: string; tags: string[] }> };
  return exported.works.find((work) => work.id === harness.workId("target"))!.tags;
}

async function patchTags(harness: ContractHarness, tags: string[]) {
  const id = harness.workId("target");
  const source = await harness.json(`/api/works/${id}/source`);
  const res = await harness.send("PATCH", `/api/works/${id}`, {
    sourceRevision: source.body.sourceRevision,
    tags,
  });
  assert.equal(res.status, 200);
}

contract("tags は保存した並びで返り、足すと末尾、外すと残りの順は変わらない", async (harness) => {
  const id = harness.workId("target");

  // tags テーブルでは bbb < aaa < ccc の id 順。保存順はそれと食い違う
  await patchTags(harness, ["ccc", "aaa", "bbb"]);
  assert.deepEqual(await detailTags(harness), ["ccc", "aaa", "bbb"]);

  await patchTags(harness, ["bbb", "ccc", "aaa"]);
  assert.deepEqual(await detailTags(harness), ["bbb", "ccc", "aaa"]);

  assert.equal((await harness.send("PUT", `/api/works/${id}/tags/ddd`)).status, 200);
  assert.deepEqual(await detailTags(harness), ["bbb", "ccc", "aaa", "ddd"]);

  assert.equal((await harness.send("DELETE", `/api/works/${id}/tags/ccc`)).status, 200);
  assert.deepEqual(await detailTags(harness), ["bbb", "aaa", "ddd"]);
  assert.deepEqual(await exportTags(harness), ["bbb", "aaa", "ddd"]);
});

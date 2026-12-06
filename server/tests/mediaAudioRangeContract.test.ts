// 音声配信の Range 規則（開放端は上限チャンクで打ち切り、閉区間・末尾指定は上限を超えても全量）。fixture・real 共通。
import assert from "node:assert/strict";
import { defineContract, type ContractHarness } from "./helpers/contractHarness.ts";

const CHUNK = 1000;
const contract = defineContract(
  { works: [{ key: "audio" }], app: { media: { chunkSizeBytes: CHUNK } } },
  { shared: true },
);

async function audioUrl(harness: ContractHarness): Promise<string> {
  const { body } = await harness.json(`/api/works/${harness.workId("audio")}`);
  return `/api/media/audio/${harness.workId("audio")}/${body.playlists[0].tracks[0].file}`;
}

async function totalSize(harness: ContractHarness, url: string): Promise<number> {
  const whole = await harness.request(url);
  assert.equal(whole.status, 200);
  const size = Number(whole.headers.get("content-length"));
  await whole.body?.cancel();
  return size;
}

contract("開放端Rangeは上限チャンクサイズで打ち切った206を返す", async (harness) => {
  const url = await audioUrl(harness);
  const total = await totalSize(harness, url);
  assert.ok(total > 5044);

  const res = await harness.request(url, { headers: { Range: "bytes=44-" } });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get("content-range"), `bytes 44-${44 + CHUNK - 1}/${total}`);
  assert.equal(res.headers.get("content-length"), String(CHUNK));
  assert.equal((await res.arrayBuffer()).byteLength, CHUNK);
});

contract("閉区間Range（bytes=N-M）は上限を超えても指定範囲全体を返す", async (harness) => {
  const url = await audioUrl(harness);
  const total = await totalSize(harness, url);

  const res = await harness.request(url, { headers: { Range: "bytes=44-5043" } });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get("content-range"), `bytes 44-5043/${total}`);
  assert.equal(res.headers.get("content-length"), "5000");
  assert.equal((await res.arrayBuffer()).byteLength, 5000);
});

contract("末尾指定Range（bytes=-N）は上限を超えても指定量全体を返す", async (harness) => {
  const url = await audioUrl(harness);
  const total = await totalSize(harness, url);

  const res = await harness.request(url, { headers: { Range: "bytes=-5000" } });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get("content-range"), `bytes ${total - 5000}-${total - 1}/${total}`);
  assert.equal(res.headers.get("content-length"), "5000");
  assert.equal((await res.arrayBuffer()).byteLength, 5000);
});

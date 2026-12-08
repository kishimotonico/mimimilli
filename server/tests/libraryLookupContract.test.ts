// GET /api/library/lookup（パレットの候補）が real/fixture 両 adapter で同じ結果になることを縛る。
import assert from "node:assert/strict";
import { defineContract, type ContractHarness } from "./helpers/contractHarness.ts";

const MANY = ["多数1", "多数2", "多数3", "多数4", "多数5", "多数6"];

const contract = defineContract({
  works: [
    { key: "prefix", title: "耳かき入門", tags: ["cv/霧島レイ", "耳かき"] },
    { key: "inside", title: "おやすみ耳かき", tags: ["cv/霧島レイ", "耳かき", "asmr"] },
    { key: "early", title: "あ耳かき", tags: ["cv/霧島レイ", "耳かき"] },
    { key: "other", title: "ボイス", tags: ["cv/天音かなで", "tag-b", "tag-a"] },
    {
      key: "rj",
      title: "別の作品",
      tags: [],
      dlsiteApplied: { rjCode: "RJ01088120", appliedTags: [] },
    },
    { key: "kana", title: "ひらがなみみかき", tags: [] },
    { key: "wild", title: "途中がワイルドカード", tags: ["wild/*/part"] },
    {
      key: "limits",
      title: "タグ上限",
      tags: ["lim-1", "lim-2", "lim-3", "lim-4", "lim-5", "lim-6"],
    },
    ...MANY.map((title) => ({ key: `many-${title}`, title })),
  ],
});

async function lookup(harness: ContractHarness, q: string) {
  const { status, body } = await harness.json(`/api/library/lookup?q=${encodeURIComponent(q)}`);
  assert.equal(status, 200);
  return body as {
    under: { path: string; count: number } | null;
    tags: Array<{ tag: string; count: number }>;
    works: Array<{ id: string; title: string; rjCode: string | null }>;
  };
}

const titles = (result: Awaited<ReturnType<typeof lookup>>) =>
  result.works.map((work) => work.title);

contract(
  "RJ コードの完全一致が先頭で、RJ・VJ の前置きと大文字小文字を問わない",
  async (harness) => {
    for (const q of [
      "RJ01088120",
      "01088120",
      "rj01088120",
      " RJ01088120 ",
      "ＲＪ０１０８８１２０",
    ]) {
      const result = await lookup(harness, q);
      assert.deepEqual(result.works, [
        { id: harness.workId("rj"), title: "別の作品", rjCode: "RJ01088120" },
      ]);
    }
    assert.deepEqual((await lookup(harness, "RJ99999999")).works, []);
  },
);

contract("タイトルの前方一致が部分一致より先で、同じ順位はタイトルのバイト順", async (harness) => {
  const result = await lookup(harness, "耳かき");
  assert.deepEqual(titles(result), ["耳かき入門", "あ耳かき", "おやすみ耳かき"]);
});

contract("作品は5件で打ち切る", async (harness) => {
  assert.deepEqual(titles(await lookup(harness, "多数")), MANY.slice(0, 5));
});

contract("読みの畳み（かな・全角半角・大文字小文字）で同じものに当たる", async (harness) => {
  assert.deepEqual(titles(await lookup(harness, "ミミカキ")), ["ひらがなみみかき"]);
  const full = await lookup(harness, "ＡＳＭＲ");
  assert.deepEqual(full.tags, [{ tag: "asmr", count: 1 }]);
  assert.deepEqual(await lookup(harness, "Asmr"), full);
});

contract("タグは全作品での件数の多い順で、同数は名前のバイト順。5件で打ち切る", async (harness) => {
  const cv = await lookup(harness, "cv");
  assert.deepEqual(cv.tags, [
    { tag: "cv/霧島レイ", count: 3 },
    { tag: "cv/天音かなで", count: 1 },
  ]);
  assert.deepEqual((await lookup(harness, "tag-")).tags, [
    { tag: "tag-a", count: 1 },
    { tag: "tag-b", count: 1 },
  ]);
  assert.deepEqual(
    (await lookup(harness, "lim-")).tags.map(({ tag }) => tag),
    ["lim-1", "lim-2", "lim-3", "lim-4", "lim-5"],
  );
});

contract(
  "パスと prefix のラベルに当たると under が付き、件数は値一覧の paths と同じ",
  async (harness) => {
    const groups = await harness.json("/api/library/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: {
          keyword: null,
          tags: { all: [], none: [] },
          added: null,
          lastPlayed: null,
          duration: null,
          bookmarked: null,
          error: null,
          extra: null,
        },
        groupBy: { kind: "tag" },
        groupSort: "count-desc",
      }),
    });
    assert.equal(groups.status, 200);
    const cvCount = groups.body.paths.find((entry: { path: string }) => entry.path === "cv").count;
    assert.equal(cvCount, 4);

    for (const q of ["cv", "CV", "ｃｖ"]) {
      assert.deepEqual((await lookup(harness, q)).under, { path: "cv", count: cvCount });
    }
    // 作品を持たない prefix・パスでも prefix でもない語は付かない
    assert.equal((await lookup(harness, "シリーズ")).under, null);
    assert.equal((await lookup(harness, "耳かき")).under, null);
    assert.equal((await lookup(harness, "cv/霧島レイ")).under, null);
  },
);

contract("途中の段が * のタグの祖先 wild/* は under にならない", async (harness) => {
  assert.equal((await lookup(harness, "wild/*")).under, null);
  assert.deepEqual((await lookup(harness, "wild")).under, { path: "wild", count: 1 });
});

contract("何にも当たらない語は空の候補を返す", async (harness) => {
  assert.deepEqual(await lookup(harness, "存在しない語zzz"), { under: null, tags: [], works: [] });
});

contract("q が空・空白だけ・101文字なら 400", async (harness) => {
  for (const q of ["", "   ", "あ".repeat(101)]) {
    const { status } = await harness.json(`/api/library/lookup?q=${encodeURIComponent(q)}`);
    assert.equal(status, 400);
  }
  assert.equal((await harness.json("/api/library/lookup")).status, 400);
  assert.equal((await harness.json(`/api/library/lookup?q=${"あ".repeat(100)}`)).status, 200);
});

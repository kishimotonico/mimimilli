// 作品の投影は本文を展開せず判断だけを読む。壊れた gzip があっても投影は落ちない。
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { Database } from "bun:sqlite";
import { emptyMetaDlsiteState } from "@mimimilli/shared";
import { DlsiteCache } from "../../src/adapters/real/dlsiteCache.ts";
import { resolveMetaDlsiteProjection } from "../../src/adapters/real/dlsiteProjection.ts";
import { makeTestDirectory } from "../helpers/testDirectory.ts";

test("壊れた gzip の snapshot があっても、DLsite 状態の投影は落ちない", () => {
  const directory = makeTestDirectory("dlsite-projection-no-decompress");
  const path = join(directory.path, "dlsite-cache.sqlite");
  const cache = directory.own(new DlsiteCache({ path, clock: () => 1_000 }));
  cache.recordSuccess({
    productCode: "RJ123456",
    parse: { parserVersion: 1, info: null },
    contentType: "text/html",
    html: "<html>ok</html>",
  });
  const sqlite = new Database(path);
  sqlite.run("UPDATE dlsite_html_snapshots SET html_gzip = x'00ff00'");
  sqlite.close(true);

  const state = resolveMetaDlsiteProjection(
    { ...emptyMetaDlsiteState(), rjCode: "RJ123456" },
    cache,
  );

  assert.equal(state.rjCode, "RJ123456");
  assert.equal(state.errorKind, "parse_error");
});

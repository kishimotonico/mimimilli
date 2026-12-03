// testDirectory.test.ts が子プロセスの bun test で実行する。cleanup を呼ばないディレクトリが終了時に消えることを確かめる。
import { test } from "node:test";
import { makeTestDirectory } from "./testDirectory.ts";

const failing = makeTestDirectory("leak-probe-failing");
failing.ownFn(null, () => {
  throw new Error("close failed");
});
const topLevel = makeTestDirectory("leak-probe-top");

test("probe", () => {
  const inTest = makeTestDirectory("leak-probe-test");
  console.log(`LEAK_PROBE_PATHS ${JSON.stringify([topLevel.path, inTest.path, failing.path])}`);
});

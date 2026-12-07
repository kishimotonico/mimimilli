// 作品の配置形式（placementKind）が詳細・一覧の両方に載り、real/fixture で同じ値になる。
import { NO_DLSITE } from "./helpers/scanLibrary.ts";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { workspacePath } from "@mimimilli/shared";
import { createApp } from "./helpers/testApp.ts";
import { createFixtureAdapter } from "../src/adapters/fixture/index.ts";
import { createTestRealAdapter } from "./helpers/realAdapter.ts";
import { writeWav } from "./helpers/sampleLibrary.ts";
import { makeTestDirectory } from "./helpers/testDirectory.ts";
import { configureRoot } from "./helpers/rootFolder.ts";
import { makeWorkSummary } from "./helpers/workTestUtils.ts";
import { worksPost } from "./helpers/libraryApi.ts";

type PlacementKind = "folder" | "audio-file";

async function placementKindsOf(
  app: ReturnType<typeof createApp>,
  ids: { folder: string; file: string },
): Promise<Record<string, PlacementKind>> {
  const result: Record<string, PlacementKind> = {};
  for (const [key, id] of Object.entries(ids)) {
    const detail = await (await app.request(`/api/works/${id}`)).json();
    result[`detail:${key}`] = detail.placementKind;
  }
  const list = await (await app.request(...worksPost({ sort: "added-desc" }))).json();
  for (const item of list.items as Array<{ id: string; placementKind: PlacementKind }>) {
    const key = item.id === ids.folder ? "folder" : "file";
    result[`list:${key}`] = item.placementKind;
  }
  return result;
}

const EXPECTED = {
  "detail:folder": "folder",
  "detail:file": "audio-file",
  "list:folder": "folder",
  "list:file": "audio-file",
};

test("placementKind: fixtureアダプタはmetaPathから配置形式を返す", async () => {
  const folder = makeWorkSummary({ id: "folder-work", physicalPath: "/library/folder-work" });
  const file = makeWorkSummary({ id: "file-work", physicalPath: "/library/a/b.wav" });
  const app = createApp(
    createFixtureAdapter({
      works: [
        { ...folder, metaPath: "/library/folder-work/mimimilli.json" },
        { ...file, metaPath: "/library/a/b.mimimilli.json" },
      ],
    }),
    { timeZone: "UTC" },
  );
  assert.deepEqual(await placementKindsOf(app, { folder: folder.id, file: file.id }), EXPECTED);
});

test("placementKind: realアダプタは登録した形式を返す", async () => {
  const directory = makeTestDirectory("work-placement-kind");
  const root = join(directory.path, "lib");
  const adapter = directory.own(createTestRealAdapter({ database: { kind: "memory" } }));
  const app = createApp(adapter, { timeZone: "UTC" });
  mkdirSync(root, { recursive: true });
  await configureRoot(adapter, root);

  const folderDir = join(root, "RJ900050_folder");
  mkdirSync(folderDir, { recursive: true });
  writeWav(join(folderDir, "track.wav"), 2);
  const audioPath = join(root, "single.wav");
  writeWav(audioPath, 2);

  const register = async (absolutePath: string): Promise<string> => {
    const res = await app.request("/api/works", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: workspacePath(absolutePath.slice(root.length + 1)),
        title: "作品",
        ...NO_DLSITE,
      }),
    });
    assert.equal(res.status, 201);
    return ((await res.json()) as { snapshot: { id: string } }).snapshot.id;
  };
  const ids = { folder: await register(folderDir), file: await register(audioPath) };
  assert.deepEqual(await placementKindsOf(app, ids), EXPECTED);
});

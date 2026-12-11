import assert from "node:assert/strict";
import { test } from "node:test";
import type { DataAdapter } from "../src/adapter/index.ts";
import { createTagPrefixMethods } from "../src/adapters/fixture/tagPrefix.ts";
import { createSmartFolderMethods } from "../src/adapters/fixture/smartFolder.ts";
import { createPlaylistMethods } from "../src/adapters/fixture/playlist.ts";
import { createCoverMediaMethods } from "../src/adapters/fixture/coverMedia.ts";
import { createDlsiteMethods } from "../src/adapters/fixture/dlsiteMethods.ts";
import { createFsMethods } from "../src/adapters/fixture/fsMethods.ts";
import { createWorkMethods } from "../src/adapters/fixture/works.ts";
import { createSettingsScanMethods } from "../src/adapters/fixture/settingsScan.ts";
import { createInitialState } from "../src/adapters/fixture/state.ts";
import { createApp } from "./helpers/testApp.ts";
import { createTestRealAdapter } from "./helpers/realAdapter.ts";

function fixtureWithoutRoot(): DataAdapter {
  const state = createInitialState({ scenario: "new-work" });
  state.rootFolder = null;
  return {
    ...createSettingsScanMethods(state),
    ...createWorkMethods(state),
    ...createTagPrefixMethods(state),
    ...createSmartFolderMethods(state),
    ...createPlaylistMethods(state),
    ...createFsMethods(state),
    ...createCoverMediaMethods(state),
    ...createDlsiteMethods(state),
    resetFixtureState: () => {},
  };
}

const builders = {
  fixture: fixtureWithoutRoot,
  real: () => createTestRealAdapter({ database: { kind: "memory" } }),
};

for (const [kind, build] of Object.entries(builders)) {
  test(`ルート未設定の候補一覧は空を返す (${kind})`, async () => {
    const app = createApp(build(), { timeZone: "UTC" });
    try {
      const res = await app.request("/api/scan/candidates");
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { scanCompleted: false, candidates: [] });
    } finally {
      await app.shutdown();
    }
  });

  test(`ルート未設定でもプレイリストの中身は返り、項目は unknown_work になる (${kind})`, async () => {
    const app = createApp(build(), { timeZone: "UTC" });
    try {
      const id = crypto.randomUUID();
      const at = "2026-01-01T00:00:00.000Z";
      const snapshot = {
        id,
        name: "p",
        position: 0,
        pinned: false,
        hidden: false,
        createdAt: at,
        lastAddedAt: at,
        items: [{ id: crypto.randomUUID(), ref: { kind: "work", workId: "w-1" }, addedAt: at }],
      };
      const restored = await app.request("/api/playlists/restore", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(snapshot),
      });
      assert.equal(restored.status, 201);
      const res = await app.request(`/api/playlists/${id}`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as { items: Array<{ state: string; work: unknown }> };
      assert.deepEqual(
        body.items.map((item) => [item.state, item.work]),
        [["unknown_work", null]],
      );
    } finally {
      await app.shutdown();
    }
  });
}

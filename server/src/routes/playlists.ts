// /playlists 以下（ADR-0053「API」）。
//   GET    /playlists                     一覧（position の順。非表示のものも含む）
//   POST   /playlists                     作成（項目は catalog で確かめる）
//   POST   /playlists/restore             削除の取り消し（DELETE の応答をそのまま戻す）
//   POST   /playlists/containing          作品を含むプレイリストの数（登録解除の確認用）
//   PUT    /playlists/order               全件の順序を置き換える
//   GET    /playlists/:id                 項目の列と、項目ごとの作品・トラックの事実
//   PATCH  /playlists/:id                 名前・ピン留め・非表示
//   DELETE /playlists/:id                 削除。消したものを返す
//   POST   /playlists/:id/items           足す（before の前へ。catalog で確かめる）
//   POST   /playlists/:id/items/restore   外したものを戻す
//   POST   /playlists/:id/items/move      動かす（before の前へ）
//   POST   /playlists/:id/items/remove    外す
import { Hono } from "hono";
import {
  playlistContainingSchema,
  playlistCreateSchema,
  playlistItemsAddSchema,
  playlistItemsMoveSchema,
  playlistItemsRemoveSchema,
  playlistItemsRestoreSchema,
  playlistOrderSchema,
  playlistPatchSchema,
  playlistSnapshotSchema,
} from "@mimimilli/shared";
import type { DataAdapter } from "../adapter/index.ts";
import type { PlaylistItemsEdit } from "../adapter/playlist.ts";
import { conflict, invalidRequest, notFound } from "../lib/httpError.ts";
import { readJsonBody } from "../lib/jsonBody.ts";

function notFoundPlaylist(id: string): never {
  notFound(`プレイリストが見つかりません: ${id}`);
}

const ITEM_EXISTS = "同じ ID の項目がすでにあります";

function unwrap<T>(id: string, result: PlaylistItemsEdit<T>): T {
  if ("ok" in result) return result.ok;
  switch (result.error) {
    case "playlist_not_found":
      notFoundPlaylist(id);
    case "before_not_found":
      conflict("前に置く項目がプレイリストにありません");
    case "item_exists":
      conflict(ITEM_EXISTS);
    case "before_is_moving":
      invalidRequest("動かす項目の前へは動かせません");
  }
}

export function playlistsRoute(adapter: DataAdapter): Hono {
  const app = new Hono();

  app.get("/playlists", async (c) => c.json(await adapter.listPlaylists()));

  app.post("/playlists", async (c) => {
    const body = await readJsonBody(c, playlistCreateSchema, "作成内容が不正です");
    const result = await adapter.createPlaylist(
      body.name,
      body.items ?? [],
      new Date().toISOString(),
    );
    return c.json(result, 201);
  });

  app.post("/playlists/restore", async (c) => {
    const snapshot = await readJsonBody(c, playlistSnapshotSchema, "戻す内容が不正です");
    const result = await adapter.restorePlaylist(snapshot);
    if ("error" in result) {
      conflict(result.error === "playlist_exists" ? `すでにあります: ${snapshot.id}` : ITEM_EXISTS);
    }
    return c.json(result.ok, 201);
  });

  app.post("/playlists/containing", async (c) => {
    const body = await readJsonBody(c, playlistContainingSchema, "作品の指定が不正です");
    const workIds = "workIds" in body ? body.workIds : await adapter.listMissingWorkIds();
    return c.json({
      playlistCount: workIds.length === 0 ? 0 : await adapter.countPlaylistsContaining(workIds),
    });
  });

  app.put("/playlists/order", async (c) => {
    const { ids } = await readJsonBody(c, playlistOrderSchema, "並び順が不正です");
    const rows = await adapter.reorderPlaylists(ids);
    if (!rows) invalidRequest("今ある行を過不足なく指定してください");
    return c.json(rows);
  });

  app.get("/playlists/:id", async (c) => {
    const id = c.req.param("id");
    const playlist = await adapter.getPlaylist(id);
    if (!playlist) notFoundPlaylist(id);
    return c.json(playlist);
  });

  app.patch("/playlists/:id", async (c) => {
    const id = c.req.param("id");
    const patch = await readJsonBody(c, playlistPatchSchema, "更新内容が不正です");
    const result = await adapter.updatePlaylist(id, patch);
    if (!result) notFoundPlaylist(id);
    if ("error" in result) conflict("非表示のものはピン留めできません");
    return c.json(result.row);
  });

  app.delete("/playlists/:id", async (c) => {
    const id = c.req.param("id");
    const deleted = await adapter.deletePlaylist(id);
    if (!deleted) notFoundPlaylist(id);
    return c.json(deleted);
  });

  app.post("/playlists/:id/items", async (c) => {
    const id = c.req.param("id");
    const body = await readJsonBody(c, playlistItemsAddSchema, "足す内容が不正です");
    const result = await adapter.addPlaylistItems(
      id,
      body.items,
      body.before,
      new Date().toISOString(),
    );
    return c.json(unwrap(id, result));
  });

  app.post("/playlists/:id/items/restore", async (c) => {
    const id = c.req.param("id");
    const body = await readJsonBody(c, playlistItemsRestoreSchema, "戻す内容が不正です");
    unwrap(id, await adapter.restorePlaylistItems(id, body.removed));
    return c.body(null, 204);
  });

  app.post("/playlists/:id/items/move", async (c) => {
    const id = c.req.param("id");
    const body = await readJsonBody(c, playlistItemsMoveSchema, "動かす内容が不正です");
    unwrap(id, await adapter.movePlaylistItems(id, body.itemIds, body.before));
    return c.body(null, 204);
  });

  app.post("/playlists/:id/items/remove", async (c) => {
    const id = c.req.param("id");
    const body = await readJsonBody(c, playlistItemsRemoveSchema, "外す内容が不正です");
    const result = await adapter.removePlaylistItems(id, body.itemIds);
    if (!result) notFoundPlaylist(id);
    return c.json(result);
  });

  return app;
}

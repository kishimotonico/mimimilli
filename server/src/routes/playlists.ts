// /playlists 以下（ADR-0053「API」）。
//   GET    /playlists                    一覧（position の順。非表示のものも含む）
//   POST   /playlists                    作成（削除の取り消しも DELETE の応答を送り直してここを通る）
//   PUT    /playlists/order              全件の順序を置き換える
//   GET    /playlists/:id                保存している事実と項目の列
//   PATCH  /playlists/:id                名前・ピン留め・非表示
//   DELETE /playlists/:id                削除。消したものを返す
//   POST   /playlists/:id/items          足す（before の前へ）
//   POST   /playlists/:id/items/move     動かす（before の前へ）
//   POST   /playlists/:id/items/remove   外す
import { Hono } from "hono";
import {
  playlistCreateSchema,
  playlistItemsAddSchema,
  playlistItemsMoveSchema,
  playlistItemsRemoveSchema,
  playlistOrderSchema,
  playlistPatchSchema,
  type ItemRef,
  type PlaylistCreateResult,
  type PlaylistItemsAddResult,
} from "@mimimilli/shared";
import type { DataAdapter } from "../adapter/index.ts";
import type { PlaylistItemsEdit } from "../adapter/playlist.ts";
import { conflict, invalidRequest, notFound } from "../lib/httpError.ts";
import { readJsonBody } from "../lib/jsonBody.ts";

function notFoundPlaylist(id: string): never {
  notFound(`プレイリストが見つかりません: ${id}`);
}

/** catalog にある参照だけを残し、弾いた数を返す */
async function inCatalog(
  adapter: DataAdapter,
  refs: readonly ItemRef[],
): Promise<{ refs: ItemRef[]; skippedCount: number }> {
  if (refs.length === 0) return { refs: [], skippedCount: 0 };
  const found = await adapter.itemRefsInCatalog(refs);
  const kept = refs.filter((_, i) => found[i]);
  return { refs: kept, skippedCount: refs.length - kept.length };
}

function unwrap<T>(id: string, result: PlaylistItemsEdit<T>): T {
  if ("ok" in result) return result.ok;
  switch (result.error) {
    case "playlist_not_found":
      notFoundPlaylist(id);
    case "before_not_found":
      conflict("前に置く項目がプレイリストにありません");
    case "item_not_found":
      conflict("動かす項目がプレイリストにありません");
    case "before_is_moving":
      invalidRequest("動かす項目の前へは動かせません");
  }
}

export function playlistsRoute(adapter: DataAdapter): Hono {
  const app = new Hono();

  app.get("/playlists", async (c) => c.json(await adapter.listPlaylists()));

  app.post("/playlists", async (c) => {
    const body = await readJsonBody(c, playlistCreateSchema, "作成内容が不正です");
    const { refs, skippedCount } = await inCatalog(adapter, body.items ?? []);
    const id = body.id ?? crypto.randomUUID();
    const now = new Date().toISOString();
    const playlist = await adapter.createPlaylist({
      id,
      name: body.name,
      items: refs,
      position: body.position,
      pinned: body.pinned ?? false,
      hidden: body.hidden ?? false,
      createdAt: now,
      lastAddedAt: body.lastAddedAt !== undefined ? body.lastAddedAt : refs.length > 0 ? now : null,
    });
    if (!playlist) conflict(`すでにあります: ${id}`);
    return c.json({ playlist, skippedCount } satisfies PlaylistCreateResult, 201);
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
    const { refs, skippedCount } = await inCatalog(adapter, body.items);
    const { itemIds } = unwrap(
      id,
      await adapter.addPlaylistItems(id, refs, body.before, new Date().toISOString()),
    );
    return c.json({ itemIds, skippedCount } satisfies PlaylistItemsAddResult);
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

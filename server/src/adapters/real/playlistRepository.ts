import { and, asc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import type {
  ItemRef,
  Playlist,
  PlaylistDetail,
  PlaylistItem,
  PlaylistItemsRemoveResult,
  PlaylistPatch,
  PlaylistSnapshot,
  RemovedPlaylistItem,
} from "@mimimilli/shared";
import type { PlaylistItemsEdit, PlaylistUpdateResult } from "../../adapter/playlist.ts";
import {
  insertItems,
  moveItems,
  playlistFlags,
  playlistInsertion,
  playlistReorder,
  removeItems,
  restoreItems,
} from "../../core/playlistOrder.ts";
import type { Db } from "./db.ts";
import { chunk, SQLITE_IN_CHUNK_SIZE } from "./workQuerySql.ts";
import { playlistItems, playlists } from "./userSchema.ts";

type ItemRow = typeof playlistItems.$inferSelect;

function refOf(row: ItemRow): ItemRef {
  return row.kind === "track" && row.trackId !== null
    ? { kind: "track", workId: row.workId, trackId: row.trackId }
    : { kind: "work", workId: row.workId };
}

function itemOf(row: ItemRow): PlaylistItem {
  return { id: row.id, ref: refOf(row), addedAt: row.addedAt };
}

/** user DB の playlists・playlist_items。規則は core/playlistOrder に任せ、結果を書く */
export class PlaylistRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  list(): Playlist[] {
    return this.db.user
      .select()
      .from(playlists)
      .orderBy(asc(playlists.position), asc(playlists.createdAt), asc(playlists.id))
      .all();
  }

  get(id: string): PlaylistDetail | null {
    const row = this.row(id);
    return row ? { ...row, items: this.itemRows(id).map(itemOf) } : null;
  }

  /** 新しい ID で末尾に作る。refs は catalog で確かめ済み */
  create(name: string, refs: readonly ItemRef[], now: string): PlaylistDetail {
    return this.db.userTransaction(() => {
      const id = crypto.randomUUID();
      this.insertRow({
        id,
        name,
        position: undefined,
        pinned: false,
        hidden: false,
        createdAt: now,
        lastAddedAt: refs.length > 0 ? now : null,
      });
      this.insertItemRows(
        id,
        refs.map((ref) => ({ id: crypto.randomUUID(), ref, addedAt: now })),
      );
      return this.get(id)!;
    });
  }

  restore(
    snapshot: PlaylistSnapshot,
  ): { ok: PlaylistDetail } | { error: "playlist_exists" | "item_exists" } {
    return this.db.userTransaction(() => {
      if (this.row(snapshot.id)) return { error: "playlist_exists" };
      if (this.anyItemExists(snapshot.items.map((item) => item.id))) {
        return { error: "item_exists" };
      }
      const { items, ...row } = snapshot;
      this.insertRow(row);
      this.insertItemRows(snapshot.id, items);
      return { ok: this.get(snapshot.id)! };
    });
  }

  update(id: string, patch: PlaylistPatch): PlaylistUpdateResult | null {
    return this.db.userTransaction(() => {
      const current = this.row(id);
      if (!current) return null;
      const flags = playlistFlags(current, patch);
      if ("error" in flags) return flags;
      this.db.user
        .update(playlists)
        .set({ ...(patch.name === undefined ? {} : { name: patch.name }), ...flags })
        .where(eq(playlists.id, id))
        .run();
      return { row: this.row(id)! };
    });
  }

  reorder(ids: readonly string[]): Playlist[] | null {
    return this.db.userTransaction(() => {
      const positions = playlistReorder(
        this.list().map((row) => row.id),
        ids,
      );
      if (!positions) return null;
      for (const [id, position] of positions) {
        this.db.user.update(playlists).set({ position }).where(eq(playlists.id, id)).run();
      }
      return this.list();
    });
  }

  delete(id: string): PlaylistSnapshot | null {
    return this.db.userTransaction(() => {
      const row = this.row(id);
      if (!row) return null;
      const items = this.itemRows(id).map(itemOf);
      this.db.user.delete(playlists).where(eq(playlists.id, id)).run();
      return { ...row, items };
    });
  }

  /** refs は catalog で確かめ済み */
  addItems(
    id: string,
    refs: readonly ItemRef[],
    before: string | null,
    now: string,
  ): PlaylistItemsEdit<{ itemIds: string[] }> {
    return this.db.userTransaction(() => {
      if (!this.row(id)) return { error: "playlist_not_found" };
      const added = refs.map((ref) => ({ id: crypto.randomUUID(), ref, addedAt: now }));
      const placed = insertItems(
        this.itemRows(id).map((row) => row.id),
        added.map((item) => item.id),
        before,
      );
      if ("error" in placed) return placed;
      this.insertItemRows(id, added);
      this.writeItemPositions(placed.order);
      if (added.length > 0) {
        this.db.user.update(playlists).set({ lastAddedAt: now }).where(eq(playlists.id, id)).run();
      }
      return { ok: { itemIds: added.map((item) => item.id) } };
    });
  }

  restoreItems(id: string, removed: readonly RemovedPlaylistItem[]): PlaylistItemsEdit<null> {
    return this.db.userTransaction(() => {
      if (!this.row(id)) return { error: "playlist_not_found" };
      const placed = restoreItems(
        this.itemRows(id).map((row) => row.id),
        removed,
      );
      if ("error" in placed) return placed;
      if (this.anyItemExists(removed.map((item) => item.id))) return { error: "item_exists" };
      this.insertItemRows(id, removed);
      this.writeItemPositions(placed.order);
      return { ok: null };
    });
  }

  moveItems(
    id: string,
    itemIds: readonly string[],
    before: string | null,
  ): PlaylistItemsEdit<null> {
    return this.db.userTransaction(() => {
      if (!this.row(id)) return { error: "playlist_not_found" };
      const placed = moveItems(
        this.itemRows(id).map((row) => row.id),
        itemIds,
        before,
      );
      if ("error" in placed) return placed;
      this.writeItemPositions(placed.order);
      return { ok: null };
    });
  }

  removeItems(id: string, itemIds: readonly string[]): PlaylistItemsRemoveResult | null {
    return this.db.userTransaction(() => {
      if (!this.row(id)) return null;
      const rows = this.itemRows(id);
      const { order, removed } = removeItems(
        rows.map((row) => row.id),
        itemIds,
      );
      for (const ids of chunk(
        removed.map((item) => item.id),
        SQLITE_IN_CHUNK_SIZE,
      )) {
        this.db.user.delete(playlistItems).where(inArray(playlistItems.id, ids)).run();
      }
      this.writeItemPositions(order);
      const byId = new Map(rows.map((row) => [row.id, row]));
      return {
        removed: removed.map(({ id: itemId, before }) => ({
          ...itemOf(byId.get(itemId)!),
          before,
        })),
      };
    });
  }

  countContaining(workIds: readonly string[]): number {
    const found = new Set<string>();
    for (const ids of chunk([...new Set(workIds)], SQLITE_IN_CHUNK_SIZE)) {
      for (const row of this.db.user
        .selectDistinct({ playlistId: playlistItems.playlistId })
        .from(playlistItems)
        .where(inArray(playlistItems.workId, ids))
        .all()) {
        found.add(row.playlistId);
      }
    }
    return found.size;
  }

  /** 登録解除。作品を指す項目を消して、残った項目の位置を詰める。呼び出し側のトランザクションの中で使う */
  removeWorkItems(workId: string): void {
    const touched = this.db.user
      .delete(playlistItems)
      .where(eq(playlistItems.workId, workId))
      .returning({ playlistId: playlistItems.playlistId })
      .all();
    for (const playlistId of new Set(touched.map((row) => row.playlistId))) {
      this.writeItemPositions(this.itemRows(playlistId).map((row) => row.id));
    }
  }

  private row(id: string): Playlist | undefined {
    return this.db.user.select().from(playlists).where(eq(playlists.id, id)).get();
  }

  /** position を省くと末尾。渡した位置が埋まっていれば、その位置以降を後ろへ送る */
  private insertRow(row: Omit<Playlist, "position"> & { position: number | undefined }): void {
    const { at, shift } = playlistInsertion(
      this.db.user
        .select({ position: playlists.position })
        .from(playlists)
        .all()
        .map((existing) => existing.position),
      row.position,
    );
    if (shift) {
      this.db.user
        .update(playlists)
        .set({ position: sql`${playlists.position} + 1` })
        .where(gte(playlists.position, at))
        .run();
    }
    this.db.user
      .insert(playlists)
      .values({ ...row, position: at })
      .run();
  }

  private anyItemExists(ids: readonly string[]): boolean {
    return chunk([...ids], SQLITE_IN_CHUNK_SIZE).some(
      (part) =>
        this.db.user
          .select({ id: playlistItems.id })
          .from(playlistItems)
          .where(inArray(playlistItems.id, part))
          .get() !== undefined,
    );
  }

  private itemRows(id: string): ItemRow[] {
    return this.db.user
      .select()
      .from(playlistItems)
      .where(eq(playlistItems.playlistId, id))
      .orderBy(asc(playlistItems.position))
      .all();
  }

  /** 位置は渡した順の通し番号で仮に置く。並びは呼び出し側が writeItemPositions で決める */
  private insertItemRows(
    playlistId: string,
    items: ReadonlyArray<{ id: string; ref: ItemRef; addedAt: string }>,
  ): void {
    for (const [position, { id, ref, addedAt }] of items.entries()) {
      this.db.user
        .insert(playlistItems)
        .values({
          id,
          playlistId,
          position,
          kind: ref.kind,
          workId: ref.workId,
          trackId: ref.kind === "track" ? ref.trackId : null,
          addedAt,
        })
        .run();
    }
  }

  /** 位置が変わった行だけを書く */
  private writeItemPositions(order: readonly string[]): void {
    for (const [position, id] of order.entries()) {
      this.db.user
        .update(playlistItems)
        .set({ position })
        .where(and(eq(playlistItems.id, id), ne(playlistItems.position, position)))
        .run();
    }
  }
}

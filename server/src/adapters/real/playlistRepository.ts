import { and, asc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import type {
  ItemRef,
  Playlist,
  PlaylistDeleted,
  PlaylistDetail,
  PlaylistItem,
  PlaylistItemsRemoveResult,
  PlaylistPatch,
} from "@mimimilli/shared";
import type {
  PlaylistInsert,
  PlaylistItemsEdit,
  PlaylistUpdateResult,
} from "../../adapter/playlist.ts";
import {
  insertItems,
  moveItems,
  playlistFlags,
  playlistInsertion,
  playlistReorder,
  removeItems,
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

  create(input: PlaylistInsert): PlaylistDetail | null {
    return this.db.userTransaction(() => {
      if (this.row(input.id)) return null;
      const { at, shift } = playlistInsertion(
        this.db.user
          .select({ position: playlists.position })
          .from(playlists)
          .all()
          .map((row) => row.position),
        input.position,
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
        .values({
          id: input.id,
          name: input.name,
          position: at,
          pinned: input.pinned,
          hidden: input.hidden,
          createdAt: input.createdAt,
          lastAddedAt: input.lastAddedAt,
        })
        .run();
      this.insertItemRows(
        input.id,
        input.items.map((ref) => ({ id: crypto.randomUUID(), ref })),
        input.createdAt,
      );
      return this.get(input.id);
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

  delete(id: string): PlaylistDeleted | null {
    return this.db.userTransaction(() => {
      const row = this.row(id);
      if (!row) return null;
      const items = this.itemRows(id).map(refOf);
      this.db.user.delete(playlists).where(eq(playlists.id, id)).run();
      return {
        id: row.id,
        name: row.name,
        position: row.position,
        pinned: row.pinned,
        hidden: row.hidden,
        lastAddedAt: row.lastAddedAt,
        items,
      };
    });
  }

  addItems(
    id: string,
    refs: readonly ItemRef[],
    before: string | null,
    now: string,
  ): PlaylistItemsEdit<{ itemIds: string[] }> {
    return this.db.userTransaction(() => {
      if (!this.row(id)) return { error: "playlist_not_found" };
      const added = refs.map((ref) => ({ id: crypto.randomUUID(), ref }));
      const placed = insertItems(
        this.itemRows(id).map((row) => row.id),
        added.map((item) => item.id),
        before,
      );
      if ("error" in placed) return placed;
      this.insertItemRows(id, added, now);
      this.writeItemPositions(placed.order);
      if (added.length > 0) {
        this.db.user.update(playlists).set({ lastAddedAt: now }).where(eq(playlists.id, id)).run();
      }
      return { ok: { itemIds: added.map((item) => item.id) } };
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
        removed: removed.map((item) => ({ ...item, ref: refOf(byId.get(item.id)!) })),
      };
    });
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

  private itemRows(id: string): ItemRow[] {
    return this.db.user
      .select()
      .from(playlistItems)
      .where(eq(playlistItems.playlistId, id))
      .orderBy(asc(playlistItems.position))
      .all();
  }

  private insertItemRows(
    playlistId: string,
    items: ReadonlyArray<{ id: string; ref: ItemRef }>,
    addedAt: string,
  ): void {
    for (const [position, { id, ref }] of items.entries()) {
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

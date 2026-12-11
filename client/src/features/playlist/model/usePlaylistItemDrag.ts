// プレイリストの画面の中の項目の並べ替え。行をドラッグ元にし、一覧全体をドロップ先にして、
// 落とした位置（行の間の線）を ポインターの高さから決める。選択中の行を掴んだら選択全体を運ぶ。

import { useEffect, useMemo, useState, type RefObject } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import {
  dropTargetForElements,
  monitorForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { autoScrollForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element";
import type { PlaylistItemView } from "@mimimilli/shared";
import {
  playlistItemDragData,
  playlistItemDragOf,
} from "../../../entities/playlist/model/itemDrag";
import { isPlayableItem, planItemMove } from "../../../entities/playlist/model/playlistItems";
import { useLatest } from "../../../shared/lib/useLatest";
import { setWorkDragPreview } from "../../../entities/work/ui/WorkDragPreview";
import type { PlaylistRowDrag } from "../ui/PlaylistItemRow";

const SLOT = "playlistItemSlot";
const PREVIEW_COVERS = 3;

/** ポインターの高さから、行の間の位置（0 から項目数。slot の項目の前）を決める */
function resolveSlot(list: HTMLElement, clientY: number): number | null {
  const nodes = [...list.querySelectorAll<HTMLElement>("[data-item-id][data-index]")];
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  if (!first || !last) return null;
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    if (clientY >= rect.bottom) continue;
    const index = Number(node.dataset.index);
    return clientY < rect.top || clientY < rect.top + rect.height / 2 ? index : index + 1;
  }
  return Number(last.dataset.index) + 1;
}

function loadedCoverSrc(list: Element | null, itemId: string): string | null {
  const img = list?.querySelector(`[data-item-id="${CSS.escape(itemId)}"] img`);
  return img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0
    ? img.currentSrc
    : null;
}

interface Options {
  scrollRef: RefObject<HTMLDivElement | null>;
  playlistId: string;
  items: readonly PlaylistItemView[];
  /** 掴んだ行を含む、運ぶ項目の ID。一覧の順 */
  idsFor: (grabbedId: string) => string[];
  onMove: (ids: readonly string[], before: string | null, grabbedId: string) => void;
}

export interface PlaylistItemDragState {
  source: PlaylistRowDrag;
  /** 運ばれている項目 */
  draggingIds: ReadonlySet<string> | null;
  /** 線を出す位置。項目の前（項目数なら末尾）。動かしても並びが変わらないときは null */
  dropSlot: number | null;
}

export function usePlaylistItemDrag({
  scrollRef,
  playlistId,
  items,
  idsFor,
  onMove,
}: Options): PlaylistItemDragState {
  const latest = useLatest({ items, idsFor, onMove, playlistId });
  const [draggingIds, setDraggingIds] = useState<ReadonlySet<string> | null>(null);
  const [dropSlot, setDropSlot] = useState<number | null>(null);

  const source = useMemo<PlaylistRowDrag>(
    () => ({
      data: (itemId) => {
        const { items: current, idsFor: ids, playlistId: id } = latest.current;
        const itemIds = ids(itemId);
        const wanted = new Set(itemIds);
        return playlistItemDragData({
          playlistId: id,
          itemIds,
          addRefs: current
            .filter((item) => wanted.has(item.id) && isPlayableItem(item))
            .map((item) => item.ref),
          grabbedId: itemId,
        });
      },
      setPreview: (itemId, nativeSetDragImage) => {
        const { items: current, idsFor: ids } = latest.current;
        const itemIds = ids(itemId);
        const wanted = new Set(itemIds);
        const list = scrollRef.current;
        const seen = new Set<string>();
        const covers = current
          .filter((item) => {
            if (!wanted.has(item.id) || item.work === null || seen.has(item.ref.workId)) {
              return false;
            }
            seen.add(item.ref.workId);
            return true;
          })
          .slice(0, PREVIEW_COVERS)
          .map((item) => ({
            work: {
              id: item.ref.workId,
              title: item.work?.title ?? "",
              cover: item.work?.coverVersion ? { version: item.work.coverVersion } : null,
            },
            loadedSrc: loadedCoverSrc(list, item.id),
          }));
        setWorkDragPreview(nativeSetDragImage, covers, itemIds.length);
      },
    }),
    [latest, scrollRef],
  );

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const accepts = ({ source: dragged }: { source: { data: Record<string | symbol, unknown> } }) =>
      playlistItemDragOf(dragged.data)?.playlistId === latest.current.playlistId;
    const slotOf = (
      data: Record<string | symbol, unknown>,
      dragged: { data: Record<string | symbol, unknown> },
    ) => {
      const drag = playlistItemDragOf(dragged.data);
      const slot = data[SLOT] as number | null;
      if (!drag || slot === null) return null;
      const plan = planItemMove(latest.current.items, new Set(drag.itemIds), slot);
      return plan ? { slot, drag, plan } : null;
    };
    return combine(
      autoScrollForElements({ element, canScroll: accepts }),
      dropTargetForElements({
        element,
        canDrop: accepts,
        getData: ({ input }) => ({ [SLOT]: resolveSlot(element, input.clientY) }),
        onDrag: ({ self, source: dragged }) =>
          setDropSlot(slotOf(self.data, dragged)?.slot ?? null),
        onDragLeave: () => setDropSlot(null),
        onDrop: ({ self, source: dragged }) => {
          setDropSlot(null);
          const target = slotOf(self.data, dragged);
          if (!target) return;
          latest.current.onMove(target.drag.itemIds, target.plan.before, target.drag.grabbedId);
        },
      }),
      monitorForElements({
        canMonitor: accepts,
        onDragStart: ({ source: dragged }) =>
          setDraggingIds(new Set(playlistItemDragOf(dragged.data)?.itemIds ?? [])),
        onDrop: () => {
          setDraggingIds(null);
          setDropSlot(null);
        },
      }),
    );
  }, [scrollRef, latest]);

  return { source, draggingIds, dropSlot };
}

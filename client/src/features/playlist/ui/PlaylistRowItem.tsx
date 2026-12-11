import { useEffect, useRef, useState } from "react";
import { dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { refDragOf } from "../../../entities/playlist/model/dragRefs";
import { cn } from "../../../shared/lib/cn";
import { I } from "../../../shared/ui/Icon";
import { acceptsOnRow, playlistRowDropData } from "../model/usePlaylistRowDrop";

interface PlaylistRowItemProps {
  id: string;
  name: string;
  pinned: boolean;
  active: boolean;
  /** ドラッグ中の見え方。drop は落とせる先、dim は先にならない行 */
  drag: "drop" | "dim" | null;
  onSelect: () => void;
}

export default function PlaylistRowItem({
  id,
  name,
  pinned,
  active,
  drag,
  onSelect,
}: PlaylistRowItemProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const [over, setOver] = useState(false);
  const accepts = drag === "drop";

  useEffect(() => {
    const element = ref.current;
    if (!element || !accepts) return;
    const cleanup = dropTargetForElements({
      element,
      canDrop: ({ source }) => {
        const dragged = refDragOf(source.data);
        return dragged !== null && acceptsOnRow(dragged, id);
      },
      getData: () => playlistRowDropData(id),
      onDragEnter: () => setOver(true),
      onDragLeave: () => setOver(false),
      onDrop: () => setOver(false),
    });
    return () => {
      cleanup();
      setOver(false);
    };
  }, [accepts, id]);

  return (
    <button
      ref={ref}
      type="button"
      data-sidebar-row={id}
      className={cn(
        "mll-sbrow",
        active && "is-on",
        drag === "drop" && "is-work-drop",
        drag === "dim" && "is-work-dim",
        drag === "drop" && over && "is-work-over",
      )}
      aria-current={active ? "true" : undefined}
      onClick={onSelect}
    >
      <I.playlist size={15} />
      <span className="nm">{name}</span>
      {pinned && (
        <span className="pin" aria-label="ピン留め">
          <I.pin size={12} />
        </span>
      )}
    </button>
  );
}

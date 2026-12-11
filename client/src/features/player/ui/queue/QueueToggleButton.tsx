import { useEffect, useRef, useState, type RefObject } from "react";
import { dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { cn } from "../../../../shared/lib/cn";
import { useLatest } from "../../../../shared/lib/useLatest";
import { refDragOf } from "../../../../entities/playlist/model/dragRefs";
import { isQueueDrag, useEnqueueDrop, useQueueDragging } from "../../model/queueDrop";
import { SHORTCUTS } from "../../../../shared/lib/shortcuts";
import { I } from "../../../../shared/ui/Icon";
import IconButton from "../../../../shared/ui/IconButton";
import WithTooltip from "../../../../shared/ui/tooltip/WithTooltip";
import { useQueuePanelControls } from "../../model/queuePanel";

export function queueToggleText(open: boolean): string {
  return open ? "キューを閉じる" : "キューを開く";
}

export const QUEUE_DROP_HOVER_OPEN_MS = 600;

/** バーのキューボタンを、作品・トラックの落とし先にする（末尾へ足す）。留まるとパネルを開く */
function useQueueButtonDrop(ref: RefObject<HTMLElement | null>) {
  const dragging = useQueueDragging();
  const [over, setOver] = useState(false);
  const enqueueDrop = useEnqueueDrop();
  const { open, toggle } = useQueuePanelControls();
  const latest = useLatest({ open, toggle, enqueueDrop });

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(timer);
      timer = undefined;
    };
    const cleanup = dropTargetForElements({
      element,
      canDrop: isQueueDrag,
      onDragEnter: () => {
        setOver(true);
        stop();
        timer = setTimeout(() => {
          if (!latest.current.open) latest.current.toggle("pointer");
        }, QUEUE_DROP_HOVER_OPEN_MS);
      },
      onDragLeave: () => {
        setOver(false);
        stop();
      },
      onDrop: ({ source }) => {
        setOver(false);
        stop();
        const drag = refDragOf(source.data);
        if (drag) latest.current.enqueueDrop(drag, "end");
      },
    });
    return () => {
      cleanup();
      stop();
      setOver(false);
    };
  }, [ref, latest]);

  return { dragging, over };
}

type Surface = "bar" | "popup" | "focus";

/** キューのパネルの入口。バーは音量の右、ポップアップはヘッダーの ⌄ の左、集中モードはミニ操作の並び */
export default function QueueToggleButton({ surface }: { surface: Surface }) {
  return surface === "bar" ? <BarQueueToggleButton /> : <ToggleButton surface={surface} />;
}

function BarQueueToggleButton() {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const drop = useQueueButtonDrop(buttonRef);
  return <ToggleButton surface="bar" buttonRef={buttonRef} drop={drop} />;
}

function ToggleButton({
  surface,
  buttonRef,
  drop,
}: {
  surface: Surface;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  drop?: { dragging: boolean; over: boolean };
}) {
  const { open, toggle } = useQueuePanelControls();
  const text = queueToggleText(open);
  const onClick = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    toggle("pointer");
  };

  if (surface === "popup") {
    return (
      <IconButton
        size="sm"
        icon={I.queue}
        label={text}
        shortcut={SHORTCUTS.toggleQueue}
        active={open}
        className={open ? "text-acc" : undefined}
        data-queue-entry
        onClick={onClick}
      />
    );
  }
  return (
    <WithTooltip content={text} shortcut={SHORTCUTS.toggleQueue}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={text}
        aria-pressed={open}
        data-queue-entry
        className={cn(
          surface === "bar" ? "mle-bar1__track-button" : "mle-focus__queue-button",
          open && "is-on",
          drop?.dragging && "is-queue-drop",
          drop?.dragging && drop.over && "is-queue-over",
        )}
        onClick={onClick}
      >
        <I.queue size={surface === "bar" ? 16 : 15} />
      </button>
    </WithTooltip>
  );
}

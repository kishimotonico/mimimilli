import { cn } from "../../../../shared/lib/cn";
import { SHORTCUTS } from "../../../../shared/lib/shortcuts";
import { I } from "../../../../shared/ui/Icon";
import IconButton from "../../../../shared/ui/IconButton";
import WithTooltip from "../../../../shared/ui/tooltip/WithTooltip";
import { useQueuePanelControls } from "../../model/queuePanel";

export function queueToggleText(open: boolean): string {
  return open ? "キューを閉じる" : "キューを開く";
}

/** キューのパネルの入口。バーは音量の右、ポップアップはヘッダーの ⌄ の左、集中モードはミニ操作の並び */
export default function QueueToggleButton({ surface }: { surface: "bar" | "popup" | "focus" }) {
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
        type="button"
        aria-label={text}
        aria-pressed={open}
        data-queue-entry
        className={cn(
          surface === "bar" ? "mle-bar1__track-button" : "mle-focus__queue-button",
          open && "is-on",
        )}
        onClick={onClick}
      >
        <I.queue size={surface === "bar" ? 16 : 15} />
      </button>
    </WithTooltip>
  );
}

import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import { formatTime } from "../../../shared/lib/format";
import { cn } from "../../../shared/lib/cn";
import { I } from "../../../shared/ui/Icon";
import IconButton from "../../../shared/ui/IconButton";
import { isAbRepeatEstablished } from "../../../entities/player/model/playerCoreState";
import type { PlayerState } from "../model/usePlayerState";

interface ABRepeatBarProps {
  abRepeat: PlayerState["abRepeat"];
  onSetABPoint: (point: "a" | "b") => void;
  onClearABRepeat: () => void;
}

export default function ABRepeatBar({ abRepeat, onSetABPoint, onClearABRepeat }: ABRepeatBarProps) {
  const hasABRepeat = isAbRepeatEstablished(abRepeat);

  return (
    <div className="mle-nowplaying__controls-ab flex items-center gap-2 whitespace-nowrap pt-2.5">
      <span className="font-mono text-label uppercase tracking-[0.08em] text-ink-2">
        A-Bリピート
      </span>
      <WithTooltip content="A地点を設定">
        <button
          type="button"
          aria-label="A地点を設定"
          onClick={() => onSetABPoint("a")}
          className={cn(
            "grid h-[26px] w-[26px] cursor-pointer place-items-center rounded-2 font-mono text-mono font-bold",
            abRepeat.a !== null ? "bg-acc-soft text-acc" : "text-ink-1 hover:bg-paper-2",
          )}
        >
          A
        </button>
      </WithTooltip>
      <WithTooltip content="B地点を設定">
        <button
          type="button"
          aria-label="B地点を設定"
          onClick={() => onSetABPoint("b")}
          className={cn(
            "grid h-[26px] w-[26px] cursor-pointer place-items-center rounded-2 font-mono text-mono font-bold",
            abRepeat.b !== null ? "bg-acc-soft text-acc" : "text-ink-1 hover:bg-paper-2",
          )}
        >
          B
        </button>
      </WithTooltip>
      {(abRepeat.a !== null || abRepeat.b !== null) && (
        <>
          <span className="font-mono text-mono text-ink-2">
            {abRepeat.a !== null ? formatTime(abRepeat.a) : "--:--"}
            {" – "}
            {abRepeat.b !== null ? formatTime(abRepeat.b) : "--:--"}
          </span>
          <IconButton size="sm" icon={I.x} label="A-Bリピートを解除" onClick={onClearABRepeat} />
        </>
      )}
      {hasABRepeat && (
        <span className="font-mono text-mono text-acc" aria-live="polite">
          リピート中
        </span>
      )}
    </div>
  );
}

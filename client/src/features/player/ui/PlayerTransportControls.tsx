import { I } from "../../../shared/ui/Icon";
import { cn } from "../../../shared/lib/cn";
import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import PlaybackRatePicker from "./PlaybackRatePicker";
import { PLAYER_CONTROL_TEXT, togglePlayText } from "./playerControlText";

interface PlayerTransportControlsProps {
  isPlaying: boolean;
  volume: number;
  loop: boolean;
  channelSwap: boolean;
  playbackRate: number;
  isFirstTrack: boolean;
  isLastTrack: boolean;
  onTogglePlay: () => void;
  onSeekRelative: (d: number) => void;
  onNext: () => void;
  onPrev: () => void;
  onSetLoop: (l: boolean) => void;
  onSetChannelSwap: (enabled: boolean) => void;
  onSetVolume: (v: number) => void;
  onSetPlaybackRate: (r: number) => void;
}

// 円形のトランスポートボタン（±10秒 / prev / next / ループ / L⇄R入替）共通スタイル。
// IconButton のサイズ対（26/30/38px）に収まらない再生中の層専用の 40px 円のため、
// ここでは素の button + Tailwind クラスで組む。
const ROUND_BTN = "grid h-[40px] w-[40px] place-items-center rounded-full cursor-pointer";

export default function PlayerTransportControls({
  isPlaying,
  volume,
  loop,
  channelSwap,
  playbackRate,
  isFirstTrack,
  isLastTrack,
  onTogglePlay,
  onSeekRelative,
  onNext,
  onPrev,
  onSetLoop,
  onSetChannelSwap,
  onSetVolume,
  onSetPlaybackRate,
}: PlayerTransportControlsProps) {
  const { prev, next, seekBackward, seekForward } = PLAYER_CONTROL_TEXT;
  const loopText = PLAYER_CONTROL_TEXT.loop;
  const channelSwapText = PLAYER_CONTROL_TEXT.channelSwap;
  const playText = togglePlayText(isPlaying);
  return (
    <div className="mle-nowplaying__controls-transport flex items-center gap-3.5 pt-2">
      <WithTooltip content={seekBackward.text} shortcut={seekBackward.shortcut}>
        <button
          aria-label={seekBackward.text}
          data-player-control
          onClick={() => onSeekRelative(-10)}
          className={cn(ROUND_BTN, "text-ink-1")}
        >
          <span className="font-mono text-mono font-bold">−10</span>
        </button>
      </WithTooltip>
      <WithTooltip content={prev.text}>
        <button
          aria-label={prev.text}
          disabled={isFirstTrack}
          data-player-control
          onClick={onPrev}
          className={cn(ROUND_BTN, "text-ink-1 disabled:cursor-not-allowed disabled:text-ink-4")}
        >
          <I.prev size={16} />
        </button>
      </WithTooltip>
      <WithTooltip content={playText.text} shortcut={playText.shortcut}>
        <button
          aria-label={playText.text}
          data-player-control
          onClick={onTogglePlay}
          className="grid h-[56px] w-[56px] cursor-pointer place-items-center rounded-full bg-ink-0 text-paper-1"
        >
          {isPlaying ? <I.pause size={18} /> : <I.play size={18} />}
        </button>
      </WithTooltip>
      <WithTooltip content={next.text}>
        <button
          aria-label={next.text}
          disabled={isLastTrack}
          data-player-control
          onClick={onNext}
          className={cn(ROUND_BTN, "text-ink-1 disabled:cursor-not-allowed disabled:text-ink-4")}
        >
          <I.next size={16} />
        </button>
      </WithTooltip>
      <WithTooltip content={seekForward.text} shortcut={seekForward.shortcut}>
        <button
          aria-label={seekForward.text}
          data-player-control
          onClick={() => onSeekRelative(10)}
          className={cn(ROUND_BTN, "text-ink-1")}
        >
          <span className="font-mono text-mono font-bold">+10</span>
        </button>
      </WithTooltip>
      <WithTooltip content={loopText.text}>
        <button
          aria-label={loopText.text}
          aria-pressed={loop}
          data-player-control
          onClick={() => onSetLoop(!loop)}
          className={cn(ROUND_BTN, loop ? "bg-acc-soft text-acc" : "text-ink-1")}
        >
          <I.loopOne size={16} />
        </button>
      </WithTooltip>
      <WithTooltip content={channelSwapText.text}>
        <button
          aria-label={channelSwapText.text}
          aria-pressed={channelSwap}
          data-player-control
          onClick={() => onSetChannelSwap(!channelSwap)}
          className={cn(ROUND_BTN, channelSwap ? "bg-acc-soft text-acc" : "text-ink-1")}
        >
          <I.swapLR size={16} />
        </button>
      </WithTooltip>
      <PlaybackRatePicker playbackRate={playbackRate} onSetPlaybackRate={onSetPlaybackRate} />

      <div className="ml-auto flex items-center gap-2">
        <I.volume size={13} className="text-ink-3" />
        <input
          type="range"
          aria-label="音量"
          title={`音量 ${volume}%`}
          min={0}
          max={100}
          value={volume}
          onChange={(e) => onSetVolume(Number(e.target.value))}
          className="w-20 cursor-pointer accent-[var(--ink-2)]"
        />
        <span className="w-[3ch] text-right font-mono text-mono tabular-nums text-ink-2">
          {volume}
        </span>
      </div>
    </div>
  );
}

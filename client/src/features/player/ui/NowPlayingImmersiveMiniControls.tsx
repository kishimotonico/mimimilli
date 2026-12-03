// 没入モードのマウスアクティブ時だけ現れる最小トランスポート（試験導入）。
// シーク行とは独立した層。idle判定は NowPlayingImmersive 側のuseImmersiveIdle
// 1箇所に集約されており、ここへは表示用の値だけがpropsで渡ってくる
// （トラック切替では再表示されない）。削除するときは以下を消すだけでよい:
//   - このファイル
//   - NowPlayingImmersive 側の import・JSXでの呼び出し・idle propsの受け渡し
//   - now-playing-immersive.css の .mle-nowplaying__immersive-minicontrols* のルール

import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import { PLAYER_CONTROL_TEXT, togglePlayText } from "./playerControlText";
import { I } from "../../../shared/ui/Icon";
import Slider from "../../../shared/ui/Slider";
import { cn } from "../../../shared/lib/cn";
import PlaybackRatePicker from "./PlaybackRatePicker";

interface NowPlayingImmersiveMiniControlsProps {
  idle: boolean;
  isPlaying: boolean;
  volume: number;
  playbackRate: number;
  isFirstTrack: boolean;
  isLastTrack: boolean;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSetVolume: (v: number) => void;
  onSetPlaybackRate: (r: number) => void;
}

const GHOST_BTN =
  "grid h-9 w-9 place-items-center rounded-full cursor-pointer text-white/90 drop-shadow-[0_1px_5px_color-mix(in_oklch,var(--shadow-black)_65%,transparent)] hover:text-white";

export default function NowPlayingImmersiveMiniControls({
  idle,
  isPlaying,
  volume,
  playbackRate,
  isFirstTrack,
  isLastTrack,
  onTogglePlay,
  onNext,
  onPrev,
  onSetVolume,
  onSetPlaybackRate,
}: NowPlayingImmersiveMiniControlsProps) {
  const { prev, next } = PLAYER_CONTROL_TEXT;
  const playText = togglePlayText(isPlaying);
  return (
    <div
      className={cn("mle-nowplaying__immersive-minicontrols", idle && "is-idle")}
      aria-hidden={idle}
      inert={idle}
    >
      <div className="mle-nowplaying__immersive-minicontrols-group">
        <WithTooltip content={prev.text}>
          <button
            type="button"
            aria-label={prev.text}
            disabled={isFirstTrack}
            data-player-control
            onClick={(e) => {
              e.stopPropagation();
              onPrev();
            }}
            className={cn(GHOST_BTN, "disabled:cursor-not-allowed disabled:text-white/30")}
          >
            <I.prev size={15} />
          </button>
        </WithTooltip>
        <WithTooltip content={playText.text} shortcut={playText.shortcut}>
          <button
            type="button"
            aria-label={playText.text}
            data-player-control
            onClick={(e) => {
              e.stopPropagation();
              onTogglePlay();
            }}
            className={GHOST_BTN}
          >
            {isPlaying ? <I.pause size={17} /> : <I.play size={17} />}
          </button>
        </WithTooltip>
        <WithTooltip content={next.text}>
          <button
            type="button"
            aria-label={next.text}
            disabled={isLastTrack}
            data-player-control
            onClick={(e) => {
              e.stopPropagation();
              onNext();
            }}
            className={cn(GHOST_BTN, "disabled:cursor-not-allowed disabled:text-white/30")}
          >
            <I.next size={15} />
          </button>
        </WithTooltip>
      </div>

      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- 没入面全体のトグルクリックへの伝播を遮断するだけのラッパー */}
      <div
        className="mle-nowplaying__immersive-minicontrols-group"
        onClick={(e) => e.stopPropagation()}
      >
        <PlaybackRatePicker
          playbackRate={playbackRate}
          onSetPlaybackRate={onSetPlaybackRate}
          overlay
        />
      </div>

      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- 没入面全体のトグルクリックへの伝播を遮断するだけのラッパー */}
      <div
        className="mle-nowplaying__immersive-minicontrols-group"
        onClick={(e) => e.stopPropagation()}
      >
        <I.volume
          size={13}
          className="text-white/80 drop-shadow-[0_1px_4px_color-mix(in_oklch,var(--shadow-black)_65%,transparent)]"
        />
        <Slider
          value={volume}
          min={0}
          max={100}
          label="音量"
          onValueChange={onSetVolume}
          className="w-20"
        />
      </div>
    </div>
  );
}

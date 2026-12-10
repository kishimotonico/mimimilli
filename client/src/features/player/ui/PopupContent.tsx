// 右下ポップアップの中身。日常操作（音量・トラック移動・リピート・再生速度）を並べ、
// A-B リピートと左右の入れ替えは操作行の左端の「再生オプション」メニューにまとめる。

import { useState } from "react";
import type { PlayerState } from "../model/usePlayerState";
import PopupSeek from "./PopupSeek";
import PlaybackErrorNotice from "./PlaybackErrorNotice";
import PlaybackArtwork from "./PlaybackArtwork";
import PlaybackRatePicker from "./PlaybackRatePicker";
import PlaybackOptionsMenu from "./PlaybackOptionsMenu";
import { selectFixedCoverThumbnailWidth } from "../../../entities/work/ui/coverThumbnailWidth";
import { I } from "../../../shared/ui/Icon";
import Slider from "../../../shared/ui/Slider";
import IconButton from "../../../shared/ui/IconButton";
import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import {
  nextRepeatMode,
  PLAYER_CONTROL_TEXT,
  repeatText,
  togglePlayText,
} from "./playerControlText";
import type { RepeatMode } from "../../../entities/player/model/queue";

interface PopupContentProps {
  state: PlayerState;
  onTogglePlay: () => void;
  onSeek: (t: number) => void;
  onSeekRelative: (deltaSec: number) => void;
  onSetVolume: (v: number) => void;
  onSetRepeat: (repeat: RepeatMode) => void;
  onSetChannelSwap: (enabled: boolean) => void;
  onSetABPoint: (point: "a" | "b") => void;
  onClearABRepeat: () => void;
  onSetPlaybackRate: (r: number) => void;
  onNext: () => void;
  onPrev: () => void;
  onFold: () => void;
  onOpenFocus: () => void;
  onOpenWorkPage: () => void;
  onRetryError: () => void;
  onDismissError: () => void;
}

export default function PopupContent({
  state,
  onTogglePlay,
  onSeek,
  onSeekRelative,
  onSetVolume,
  onSetRepeat,
  onSetChannelSwap,
  onSetABPoint,
  onClearABRepeat,
  onSetPlaybackRate,
  onNext,
  onPrev,
  onFold,
  onOpenFocus,
  onOpenWorkPage,
  onRetryError,
  onDismissError,
}: PopupContentProps) {
  const {
    currentWork,
    isFilePlayback,
    isPlaying,
    currentTrack: track,
    hasPrevious,
    hasNext,
    volume,
    repeat,
    playbackRate,
    playbackError,
    abRepeat,
    channelSwap,
  } = state;
  const hasWorkPage = !isFilePlayback && currentWork !== null;
  // 速度メニューが開いている間はカバー右側の±10秒ボタンと縦位置が重なるため隠す
  const [rateMenuOpen, setRateMenuOpen] = useState(false);

  const { prev, next, seekBackward, seekForward } = PLAYER_CONTROL_TEXT;
  const repeatLabel = repeatText(repeat);
  const RepeatIcon = repeat === "track" ? I.repeatOne : I.repeat;
  const playText = togglePlayText(isPlaying);

  return (
    <>
      <div className="mle-popup__head">
        {hasWorkPage ? (
          <IconButton size="sm" icon={I.arrowUR} label="作品ページ" onClick={onOpenWorkPage} />
        ) : (
          <div />
        )}
        <div className="mle-popup__head-actions">
          <IconButton size="sm" icon={I.chevD} label="バー" onClick={onFold} />
          <IconButton
            size="sm"
            icon={I.fs}
            label="集中モード"
            onClick={onOpenFocus}
            data-focus-open
          />
        </div>
      </div>

      <div className="mle-popup__cover-wrap">
        <div className="mle-popup__cover">
          {(currentWork || isFilePlayback) && (
            <PlaybackArtwork
              state={state}
              size={308}
              radius={8}
              fit="fill"
              requestWidth={selectFixedCoverThumbnailWidth(308, window.devicePixelRatio)}
            />
          )}
          {/* ±10秒: 常時薄く表示し、ホバーで強調する。速度メニューが開くと縦位置が重なるため隠す */}
          {!rateMenuOpen && (
            <>
              <WithTooltip content={seekBackward.text} shortcut={seekBackward.shortcut}>
                <button
                  className="mle-popup__skip mle-popup__skip--back"
                  aria-label={seekBackward.text}
                  data-player-control
                  onClick={() => onSeekRelative(-10)}
                >
                  <span>−10</span>
                </button>
              </WithTooltip>
              <WithTooltip content={seekForward.text} shortcut={seekForward.shortcut}>
                <button
                  className="mle-popup__skip mle-popup__skip--fwd"
                  aria-label={seekForward.text}
                  data-player-control
                  onClick={() => onSeekRelative(10)}
                >
                  <span>+10</span>
                </button>
              </WithTooltip>
            </>
          )}
          <PlaybackRatePicker
            playbackRate={playbackRate}
            onSetPlaybackRate={onSetPlaybackRate}
            onOpenChange={setRateMenuOpen}
            overlay
          />
        </div>
      </div>

      <div className="mle-popup__meta">
        <div className="mle-popup__track" title={track?.title ?? ""}>
          {track?.title ?? "—"}
        </div>
        {playbackError ? (
          <PlaybackErrorNotice
            error={playbackError}
            className="mle-popup__error"
            onRetry={onRetryError}
            onDismiss={onDismissError}
          />
        ) : hasWorkPage ? (
          <button
            type="button"
            className="mle-popup__work mle-worklink"
            title={currentWork.title}
            onClick={onOpenWorkPage}
          >
            {currentWork.title}
          </button>
        ) : (
          <div className="mle-popup__work">{isFilePlayback ? "ファイル" : ""}</div>
        )}
      </div>

      <PopupSeek onSeek={onSeek} abRepeat={abRepeat} />

      <div className="mle-popup__controls">
        <PlaybackOptionsMenu
          abRepeat={abRepeat}
          channelSwap={channelSwap}
          onSetABPoint={onSetABPoint}
          onClearABRepeat={onClearABRepeat}
          onSetChannelSwap={onSetChannelSwap}
        />
        <WithTooltip content={prev.text}>
          <button
            className="mle-popup__tbtn"
            aria-label={prev.text}
            disabled={!hasPrevious}
            data-player-control
            onClick={onPrev}
          >
            <I.prev size={16} />
          </button>
        </WithTooltip>
        <WithTooltip content={playText.text} shortcut={playText.shortcut}>
          <button
            className="mle-popup__play"
            aria-label={playText.text}
            data-player-control
            onClick={onTogglePlay}
          >
            {isPlaying ? <I.pause size={18} /> : <I.play size={18} />}
          </button>
        </WithTooltip>
        <WithTooltip content={next.text}>
          <button
            className="mle-popup__tbtn"
            aria-label={next.text}
            disabled={!hasNext}
            data-player-control
            onClick={onNext}
          >
            <I.next size={16} />
          </button>
        </WithTooltip>
        <WithTooltip content={repeatLabel.text}>
          <button
            className={`mle-popup__tbtn ${repeat !== "off" ? "is-on" : ""}`}
            aria-label={repeatLabel.text}
            data-player-control
            onClick={() => onSetRepeat(nextRepeatMode(repeat))}
          >
            <RepeatIcon size={15} />
          </button>
        </WithTooltip>
      </div>

      <div className="mle-popup__row">
        <I.volume size={14} className={volume === 0 ? "text-ink-4" : "text-ink-2"} aria-hidden />
        <Slider
          value={volume}
          min={0}
          max={100}
          label="音量"
          onValueChange={onSetVolume}
          className="mle-popup__volrange"
        />
        <span className="mle-popup__volval">{volume}</span>
      </div>
    </>
  );
}

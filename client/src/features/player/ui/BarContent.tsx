// 画面下張り付きバーの中身（最小構成）。
// カバー + トラック名/作品名 + 前/再生/次。シークバーは要素全体の下辺を使う。
// シークバー・再生操作を除く領域のクリックでポップアップへ切り替わる。

import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import { PLAYER_CONTROL_TEXT, togglePlayText } from "./playerControlText";
import type { PlayerState } from "../model/usePlayerState";
import BarSeekStrip from "./BarSeekStrip";
import BarVolumePopover from "./BarVolumePopover";
import PlaybackErrorNotice from "./PlaybackErrorNotice";
import PlaybackArtwork from "./PlaybackArtwork";
import { I } from "../../../shared/ui/Icon";
import { isFromPortaledLayer } from "../../../shared/ui/layer/layerEvents";

interface BarContentProps {
  state: PlayerState;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (t: number) => void;
  onSwitchToPopup: () => void;
  onOpenNowPlaying: () => void;
  onSetVolume: (volume: number) => void;
  onStop: () => void;
  onRetryError: () => void;
  onDismissError: () => void;
}

export default function BarContent({
  state,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onSwitchToPopup,
  onOpenNowPlaying,
  onSetVolume,
  onStop,
  onRetryError,
  onDismissError,
}: BarContentProps) {
  const {
    currentWork,
    isFilePlayback,
    isPlaying,
    tracks,
    currentTrackIndex,
    playbackError,
    volume,
  } = state;
  const track = tracks[currentTrackIndex] ?? null;
  const playText = togglePlayText(isPlaying);

  return (
    <>
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Wrapper contains the play button; making it a button would nest interactive controls. */}
      <div
        className="mle-bar1__body"
        onClick={(e) => {
          if (isFromPortaledLayer(e)) return;
          if (e.target instanceof Element && e.target.closest("button")) return;
          onSwitchToPopup();
        }}
      >
        <div className="mle-bar1__cover">
          {(currentWork || isFilePlayback) && (
            <PlaybackArtwork state={state} size={52} radius={6} />
          )}
        </div>

        <div className="mle-bar1__meta">
          <span className="mle-bar1__track" title={track?.title ?? ""}>
            {track?.title ?? "—"}
          </span>
          {playbackError ? (
            <PlaybackErrorNotice
              error={playbackError}
              className="mle-bar1__error"
              onRetry={onRetryError}
              onDismiss={onDismissError}
            />
          ) : (
            <span
              className="mle-bar1__work"
              title={isFilePlayback ? "" : (currentWork?.title ?? "")}
            >
              {isFilePlayback ? "ファイル" : (currentWork?.title ?? "")}
            </span>
          )}
        </div>

        <div className="mle-bar1__controls">
          <WithTooltip content={PLAYER_CONTROL_TEXT.prev.text}>
            <button
              className="mle-bar1__track-button"
              aria-label={PLAYER_CONTROL_TEXT.prev.text}
              disabled={currentTrackIndex <= 0}
              data-player-control
              onClick={(e) => {
                e.stopPropagation();
                onPrev();
              }}
            >
              <I.prev size={16} />
            </button>
          </WithTooltip>
          <WithTooltip content={playText.text} shortcut={playText.shortcut}>
            <button
              className="mle-bar1__play"
              aria-label={playText.text}
              data-player-control
              onClick={(e) => {
                e.stopPropagation();
                onTogglePlay();
              }}
            >
              {isPlaying ? <I.pause size={16} /> : <I.play size={16} />}
            </button>
          </WithTooltip>
          <WithTooltip content={PLAYER_CONTROL_TEXT.next.text}>
            <button
              className="mle-bar1__track-button"
              aria-label={PLAYER_CONTROL_TEXT.next.text}
              disabled={currentTrackIndex >= tracks.length - 1}
              data-player-control
              onClick={(e) => {
                e.stopPropagation();
                onNext();
              }}
            >
              <I.next size={16} />
            </button>
          </WithTooltip>
          <BarVolumePopover volume={volume} onSetVolume={onSetVolume} />
        </div>

        <WithTooltip content="バーを展開">
          <button
            type="button"
            className="mle-bar1__expand"
            aria-label="バーを展開"
            onClick={(e) => {
              e.stopPropagation();
              onSwitchToPopup();
            }}
          >
            <I.chevD size={13} style={{ transform: "rotate(180deg)" }} />
          </button>
        </WithTooltip>

        <WithTooltip content="再生中を開く">
          <button
            type="button"
            className="mle-bar1__expand"
            aria-label="再生中を開く"
            data-np-open
            onClick={(e) => {
              e.stopPropagation();
              onOpenNowPlaying();
            }}
          >
            <I.fs size={13} />
          </button>
        </WithTooltip>

        <WithTooltip content="再生を停止">
          <button
            type="button"
            className="mle-bar1__stop"
            aria-label="再生を停止"
            onClick={(e) => {
              e.stopPropagation();
              onStop();
            }}
          >
            <I.x size={13} />
          </button>
        </WithTooltip>
      </div>

      <BarSeekStrip onSeek={onSeek} />
    </>
  );
}

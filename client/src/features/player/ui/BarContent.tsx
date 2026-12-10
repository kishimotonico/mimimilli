// 画面下張り付きバーの中身（最小構成）。
// カバー + トラック名/作品名（作品ページへのリンク）+ 前/再生/次。シークバーは要素全体の下辺を使う。
// シークバー・ボタンを除く領域のクリックでポップアップへ切り替わる。

import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import { PLAYER_CONTROL_TEXT, togglePlayText } from "./playerControlText";
import type { NowPlaying } from "../../../entities/player/model/nowPlaying";
import type { PlayerState } from "../model/usePlayerState";
import BarSeekStrip from "./BarSeekStrip";
import BarVolumePopover from "./BarVolumePopover";
import PlaybackErrorNotice from "./PlaybackErrorNotice";
import PlaybackArtwork from "./PlaybackArtwork";
import QueueToggleButton from "./queue/QueueToggleButton";
import { I } from "../../../shared/ui/Icon";
import { isFromPortaledLayer } from "../../../shared/ui/layer/layerEvents";

interface BarContentProps {
  state: PlayerState;
  now: NowPlaying | null;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (t: number) => void;
  onSwitchToPopup: () => void;
  onOpenFocus: () => void;
  onOpenWorkPage: () => void;
  onSetVolume: (volume: number) => void;
  onStop: () => void;
  onRetryError: () => void;
  onDismissError: () => void;
}

export default function BarContent({
  state,
  now,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onSwitchToPopup,
  onOpenFocus,
  onOpenWorkPage,
  onSetVolume,
  onStop,
  onRetryError,
  onDismissError,
}: BarContentProps) {
  const { isPlaying, playbackError, volume, abRepeat } = state;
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
          {now && <PlaybackArtwork now={now} size={52} radius={6} />}
        </div>

        <div className="mle-bar1__meta">
          <span className="mle-bar1__track" title={now?.trackTitle ?? ""}>
            {now?.trackTitle ?? "—"}
          </span>
          {playbackError ? (
            <PlaybackErrorNotice
              error={playbackError}
              className="mle-bar1__error"
              onRetry={onRetryError}
              onDismiss={onDismissError}
            />
          ) : !now || now.kind === "file" ? (
            <span className="mle-bar1__work">{now?.workTitle ?? ""}</span>
          ) : (
            <button
              type="button"
              className="mle-bar1__work mle-worklink"
              title={now.workTitle}
              onClick={(e) => {
                e.stopPropagation();
                onOpenWorkPage();
              }}
            >
              {now.workTitle}
            </button>
          )}
        </div>

        <div className="mle-bar1__controls">
          <WithTooltip content={PLAYER_CONTROL_TEXT.prev.text}>
            <button
              className="mle-bar1__track-button"
              aria-label={PLAYER_CONTROL_TEXT.prev.text}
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
              disabled={!now?.canNext}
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
          <QueueToggleButton surface="bar" />
        </div>

        <WithTooltip content="ポップアップ">
          <button
            type="button"
            className="mle-bar1__expand"
            aria-label="ポップアップ"
            onClick={(e) => {
              e.stopPropagation();
              onSwitchToPopup();
            }}
          >
            <I.chevU size={16} />
          </button>
        </WithTooltip>

        <WithTooltip content="集中モード">
          <button
            type="button"
            className="mle-bar1__expand"
            aria-label="集中モード"
            data-focus-open
            onClick={(e) => {
              e.stopPropagation();
              onOpenFocus();
            }}
          >
            <I.fs size={14} />
          </button>
        </WithTooltip>

        <WithTooltip content="再生を終える">
          <button
            type="button"
            className="mle-bar1__stop"
            aria-label="再生を終える"
            onClick={(e) => {
              e.stopPropagation();
              onStop();
            }}
          >
            <I.x size={16} />
          </button>
        </WithTooltip>
      </div>

      <BarSeekStrip onSeek={onSeek} abRepeat={abRepeat} />
    </>
  );
}

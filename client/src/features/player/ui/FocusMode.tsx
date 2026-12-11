// 集中モード。どの画面にも重なる全面の層で、カバー全面＋環境光の背景と、最小限のオーバーレイ
// （出るボタン・タイトル・マウスアクティブ時のミニ操作）とシーク行だけを持つ。
// 開閉は AppRoute.layer が正で、再生していないのに開いていれば閉じるときと同じ規則で外す。
// 下の画面の inert は AppShell が持つ。

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { playerIsActiveAtom } from "../../../entities/player/model/atoms";
import { closeLayerAtom, layerAtom } from "../../../entities/navigation/model/appRouteStore";
import { usePlaybackService } from "../../../entities/player/model/PlaybackServiceProvider";
import { getCoverImageUrl } from "../../../entities/work/api";
import { selectFixedCoverThumbnailWidth } from "../../../entities/work/ui/coverThumbnailWidth";
import { SHORTCUTS } from "../../../shared/lib/shortcuts";
import { cn } from "../../../shared/lib/cn";
import { hasDialogLayer, isDismissClick } from "../../../shared/ui/layer/layerDom";
import { useMotionVariants } from "../../../shared/ui/useMotionVariants";
import InverseTooltips from "../../../shared/ui/tooltip/InverseTooltips";
import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import { I } from "../../../shared/ui/Icon";
import { FOCUS_IDLE_MS, useFocusIdle } from "../model/useFocusIdle";
import { usePlayerState } from "../model/usePlayerState";
import { useNowPlaying } from "../model/useNowPlaying";
import PlaybackArtwork from "./PlaybackArtwork";
import PlaybackErrorNotice from "./PlaybackErrorNotice";
import FocusMiniControls from "./FocusMiniControls";
import FocusSeek from "./FocusSeek";
import { FocusQueueBoard } from "./queue/QueuePanel";

/** ファイル再生・カバー欠損時のプレースホルダーの表示サイズ（正方形）。 */
const COVER_PLACEHOLDER_SIZE = 480;
/** 環境光風の背景は60pxブラーで潰れるため、小さいサムネイルで十分。 */
const AMBIENT_DISPLAY_SIZE = 96;
/** 再生⇄一時停止バーストを画面に留める時間（ms）。退出アニメーション分は別途乗る。 */
const BURST_HOLD_MS = 380;
/** カバー上のエラー通知のボタン。ミニコントロールと同じ白系の文字色で、ホバー・押下の地も暗い面用にする */
const ERROR_BUTTON = "text-white/90 hover:bg-white/15 hover:text-white active:bg-white/25";
/** 開いた元が消えていたときのフォーカスの戻し先（バー・ポップアップの ⤢） */
const OPENER_SELECTOR = "[data-focus-open]";

function handleEscape(event: KeyboardEvent, close: () => void) {
  if (
    !SHORTCUTS.exitFocusMode.matches(event) ||
    event.defaultPrevented ||
    event.isComposing ||
    event.repeat
  )
    return;
  if (hasDialogLayer()) return;
  event.preventDefault();
  close();
}

function FocusPlaybackBurst({ isPlaying, active }: { isPlaying: boolean; active: boolean }) {
  const { playbackBurst } = useMotionVariants();
  const [burst, setBurst] = useState<{ id: number; playing: boolean } | null>(null);
  const prevPlayingRef = useRef(isPlaying);
  const nextIdRef = useRef(0);

  useEffect(() => {
    if (!active || prevPlayingRef.current === isPlaying) {
      prevPlayingRef.current = isPlaying;
      return;
    }
    prevPlayingRef.current = isPlaying;
    nextIdRef.current += 1;
    const id = nextIdRef.current;
    setBurst({ id, playing: isPlaying });
    const timer = setTimeout(() => {
      setBurst((current) => (current?.id === id ? null : current));
    }, BURST_HOLD_MS);
    return () => clearTimeout(timer);
  }, [isPlaying, active]);

  return (
    <div className="mle-focus__burst-layer" aria-hidden>
      <AnimatePresence>
        {burst && (
          <motion.div key={burst.id} className="mle-focus__burst" {...playbackBurst()}>
            {burst.playing ? <I.play size={34} /> : <I.pause size={34} />}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function FocusSurface({ onExit }: { onExit: () => void }) {
  const isPresent = useIsPresent();
  const { fade } = useMotionVariants();
  const surfaceRef = useRef<HTMLElement>(null);
  const state = usePlayerState();
  const playback = usePlaybackService();
  const now = useNowPlaying();
  const { isPlaying, volume, playbackRate } = state;
  const trackKey = now ? `${now.workId ?? ""}\u0000${now.trackId ?? now.file ?? ""}` : null;
  // マウス移動・キー操作の監視は1箇所（このidle）に集約し、ミニコントロールへは
  // 表示用の値だけをpropsで渡す（window listener・timerの二重化を避ける）。
  const idle = useFocusIdle(isPresent);
  // タイトル・出るボタンはトラック切替のたびに一定時間だけ再表示する
  // （ミニコントロールはこの再表示規則の対象外）。
  const [trackJustChanged, setTrackJustChanged] = useState(false);
  useEffect(() => {
    setTrackJustChanged(true);
    const timer = setTimeout(() => setTrackJustChanged(false), FOCUS_IDLE_MS);
    return () => clearTimeout(timer);
  }, [trackKey]);
  const titleIdle = idle && !trackJustChanged;

  useEffect(() => {
    surfaceRef.current?.focus({ preventScroll: true });
  }, []);

  const workTitle = now?.workTitle ?? "";
  const trackTitle = now?.trackTitle ?? "—";
  const ambientUrl = now?.work?.cover
    ? getCoverImageUrl(
        now.work.id,
        now.work.cover.version,
        selectFixedCoverThumbnailWidth(AMBIENT_DISPLAY_SIZE, window.devicePixelRatio),
      )
    : null;

  return (
    <motion.section
      ref={surfaceRef}
      tabIndex={-1}
      className="mle-focus"
      aria-label="集中モード"
      inert={!isPresent}
      data-idle={titleIdle || undefined}
      onClick={(event) => {
        if (!isDismissClick(event.nativeEvent)) playback.togglePlay();
      }}
      {...fade()}
    >
      <InverseTooltips>
        <div
          className="mle-focus__ambient"
          aria-hidden
          style={ambientUrl ? { backgroundImage: `url(${ambientUrl})` } : undefined}
        />
        <div className="mle-focus__scrim" aria-hidden />
        <div className="mle-focus__cover">
          {now && (
            <PlaybackArtwork
              now={now}
              size={COVER_PLACEHOLDER_SIZE}
              radius={0}
              fit="fixed"
              objectFit="contain"
              requestWidth={selectFixedCoverThumbnailWidth(
                Math.min(window.innerWidth, 1920),
                window.devicePixelRatio,
              )}
            />
          )}
        </div>

        <FocusPlaybackBurst isPlaying={isPlaying} active={isPresent} />

        <WithTooltip content="集中モードを出る" shortcut={SHORTCUTS.exitFocusMode}>
          <button
            type="button"
            aria-label="集中モードを出る"
            className={cn("mle-focus__exit", titleIdle && "is-idle")}
            onClick={(e) => {
              e.stopPropagation();
              onExit();
            }}
          >
            <I.minimize size={16} />
          </button>
        </WithTooltip>

        <div className={cn("mle-focus__title", titleIdle && "is-idle")}>
          <div className="mle-focus__eyebrow">{workTitle}</div>
          <h1 className="mle-focus__h1">{trackTitle}</h1>
        </div>

        {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- 面全体の再生/停止トグルへの伝播を遮断するだけのラッパー */}
        <div
          className="mle-focus__seek"
          data-testid="focus-seek-row"
          onClick={(e) => e.stopPropagation()}
        >
          <PlaybackErrorNotice
            error={state.playbackError}
            className="mle-focus__error"
            iconSize={13}
            buttonClassName={ERROR_BUTTON}
            onRetry={playback.retry}
            onDismiss={playback.dismissError}
          />
          <FocusSeek
            onSeek={playback.seek}
            abRepeat={state.abRepeat}
            onSetABPointAt={playback.setAbPoint}
          />
        </div>

        <FocusMiniControls
          idle={idle}
          isPlaying={isPlaying}
          volume={volume}
          playbackRate={playbackRate}
          isLastTrack={!now?.canNext}
          onTogglePlay={playback.togglePlay}
          onNext={playback.next}
          onPrev={playback.previous}
          onSetVolume={playback.setVolume}
          onSetPlaybackRate={playback.setPlaybackRate}
        />
        <FocusQueueBoard />
      </InverseTooltips>
    </motion.section>
  );
}

export default function FocusMode() {
  const layerOpen = useAtomValue(layerAtom) !== null;
  const isActive = useAtomValue(playerIsActiveAtom);
  const close = useSetAtom(closeLayerAtom);
  const visible = layerOpen && isActive;
  const closeRequestedRef = useRef(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const wasVisibleRef = useRef(false);

  useEffect(() => {
    if (!layerOpen) {
      closeRequestedRef.current = false;
      return;
    }
    if (isActive || closeRequestedRef.current) return;
    closeRequestedRef.current = true;
    close();
  }, [layerOpen, isActive, close]);

  useEffect(() => {
    if (!visible) return;
    // 開いているメニュー（document の capture で受ける）に先を譲るため、window の bubble で受ける
    const onKeyDown = (event: KeyboardEvent) => handleEscape(event, close);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, close]);

  // 開いた元は、下の画面が inert になってフォーカスが外れる前（layout effect）に1回だけ取る。
  // 閉じたら開いた元へ戻し、消えていれば今のバー・ポップアップの ⤢ へ戻す
  useLayoutEffect(() => {
    if (!visible || wasVisibleRef.current) return;
    wasVisibleRef.current = true;
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
  }, [visible]);

  useEffect(() => {
    if (visible || !wasVisibleRef.current) return;
    wasVisibleRef.current = false;
    const opener = openerRef.current;
    const timer = setTimeout(() => {
      const target = opener?.isConnected
        ? opener
        : document.querySelector<HTMLElement>(OPENER_SELECTOR);
      target?.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(timer);
  }, [visible]);

  return (
    <AnimatePresence initial={false}>
      {visible && <FocusSurface key="focus" onExit={() => close()} />}
    </AnimatePresence>
  );
}

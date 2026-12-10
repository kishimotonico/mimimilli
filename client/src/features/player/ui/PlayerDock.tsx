import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { useCallback, useState } from "react";
import { type MotionVariant, useMotionVariants } from "../../../shared/ui/useMotionVariants";
import { playerIsActiveAtom } from "../../../entities/player/model/atoms";
import { openFocusModeAtom } from "../../../entities/navigation/model/appRouteStore";
import { openWorkPageAtom } from "../../../entities/work/model/navigationActions";
import { usePlaybackService } from "../../../entities/player/model/PlaybackServiceProvider";
import type { RepeatMode } from "../../../entities/player/model/queue";
import { usePlayerState, type PlayerState } from "../model/usePlayerState";
import { useNowPlaying, useWarmNextWork } from "../model/useNowPlaying";
import type { NowPlaying } from "../../../entities/player/model/nowPlaying";
import { usePopupDrag } from "../model/usePopupDrag";
import { playerUiModeAtom } from "../model/playerPresentationAtoms";
import { queuePanelOpenAtom } from "../model/queuePanel";
import { cn } from "../../../shared/lib/cn";
import BarContent from "./BarContent";
import PopupContent from "./PopupContent";
import { QueueDrawer } from "./queue/QueuePanel";

interface DockBarProps {
  variant: MotionVariant;
  switching: boolean;
  state: PlayerState;
  now: NowPlaying | null;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (t: number) => void;
  onSwitchToPopup: () => void;
  onOpenFocus: () => void;
  onOpenWorkPage: () => void;
  onSetVolume: (v: number) => void;
  onStop: () => void;
  onRetryError: () => void;
  onDismissError: () => void;
}

function DockBar({ variant, switching, ...barProps }: DockBarProps) {
  const isPresent = useIsPresent();
  return (
    <motion.div
      className="mle-bar1"
      data-ui-switching={switching || undefined}
      inert={!isPresent}
      {...variant}
    >
      <BarContent {...barProps} />
    </motion.div>
  );
}

interface DockPopupProps {
  variant: MotionVariant;
  switching: boolean;
  state: PlayerState;
  now: NowPlaying | null;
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

function DockPopup({ variant, switching, ...popupProps }: DockPopupProps) {
  const isPresent = useIsPresent();
  const drag = usePopupDrag();
  const queueOpen = useAtomValue(queuePanelOpenAtom);
  return (
    <motion.div
      ref={drag.popupRef}
      className={cn("mle-popup", queueOpen && "is-beside-queue")}
      data-ui-switching={switching || undefined}
      inert={!isPresent}
      drag
      dragListener={false}
      dragControls={drag.dragControls}
      dragConstraints={drag.dragConstraints}
      dragElastic={0}
      dragMomentum={false}
      style={{ x: drag.x, y: drag.y }}
      onPointerDown={drag.onPointerDown}
      onDoubleClick={drag.onDoubleClick}
      onDragEnd={drag.onDragEnd}
      {...variant}
    >
      <PopupContent {...popupProps} />
    </motion.div>
  );
}

export default function PlayerDock() {
  const state = usePlayerState();
  const now = useNowPlaying();
  useWarmNextWork();
  const playback = usePlaybackService();
  const isPlaying = useAtomValue(playerIsActiveAtom);
  const openFocus = useSetAtom(openFocusModeAtom);
  const setOpenWorkPage = useSetAtom(openWorkPageAtom);
  const [uiMode, setUiMode] = useAtom(playerUiModeAtom);
  const [switchingUiMode, setSwitchingUiMode] = useState(false);
  const { dockBarSlide, dockBarSwitch, dockPopupScale } = useMotionVariants();

  const workId = now?.workId;
  const openWorkPage = useCallback(() => {
    if (workId) setOpenWorkPage(workId);
  }, [setOpenWorkPage, workId]);

  const switchUiMode = (nextMode: "bar" | "popup") => {
    setSwitchingUiMode(true);
    setUiMode(nextMode);
  };

  const clearSwitchingUiMode = useCallback(() => {
    setSwitchingUiMode(false);
  }, []);

  const showBar = isPlaying && uiMode === "bar";
  const showPopup = isPlaying && uiMode === "popup";
  const barVariant = switchingUiMode
    ? dockBarSwitch({ waitEnter: uiMode === "bar" })
    : dockBarSlide();
  const popupVariant = dockPopupScale({ waitEnter: switchingUiMode && uiMode === "popup" });

  return (
    <>
      <AnimatePresence initial={false} onExitComplete={clearSwitchingUiMode}>
        {showBar && (
          <DockBar
            key="bar"
            variant={barVariant}
            switching={switchingUiMode}
            state={state}
            now={now}
            onTogglePlay={playback.togglePlay}
            onNext={playback.next}
            onPrev={playback.previous}
            onSeek={playback.seek}
            onSwitchToPopup={() => switchUiMode("popup")}
            onOpenFocus={() => openFocus()}
            onOpenWorkPage={openWorkPage}
            onSetVolume={playback.setVolume}
            onStop={playback.stop}
            onRetryError={playback.retry}
            onDismissError={playback.dismissError}
          />
        )}
      </AnimatePresence>
      <AnimatePresence initial={false} onExitComplete={clearSwitchingUiMode}>
        {showPopup && (
          <DockPopup
            key="popup"
            variant={popupVariant}
            switching={switchingUiMode}
            state={state}
            now={now}
            onTogglePlay={playback.togglePlay}
            onSeek={playback.seek}
            onSeekRelative={playback.seekRelative}
            onSetVolume={playback.setVolume}
            onSetRepeat={playback.setRepeat}
            onSetChannelSwap={playback.setChannelSwap}
            onSetABPoint={playback.setAbPoint}
            onClearABRepeat={playback.clearAb}
            onSetPlaybackRate={playback.setPlaybackRate}
            onNext={playback.next}
            onPrev={playback.previous}
            onFold={() => switchUiMode("bar")}
            onOpenFocus={() => openFocus()}
            onOpenWorkPage={openWorkPage}
            onRetryError={playback.retry}
            onDismissError={playback.dismissError}
          />
        )}
      </AnimatePresence>
      <QueueDrawer />
    </>
  );
}

import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { useCallback, useState } from "react";
import { type MotionVariant, useMotionVariants } from "../../../shared/ui/useMotionVariants";
import { playerIsActiveAtom } from "../../../entities/player/model/atoms";
import { openFocusModeAtom } from "../../../entities/navigation/model/appRouteStore";
import { openWorkDetailAtom } from "../../../entities/work/model/navigationActions";
import { usePlayerActions } from "../../../entities/player/model/usePlayerActions";
import { usePlayerState, type PlayerState } from "../model/usePlayerState";
import { usePopupDrag } from "../model/usePopupDrag";
import { playerUiModeAtom } from "../model/playerPresentationAtoms";
import BarContent from "./BarContent";
import PopupContent from "./PopupContent";

interface DockBarProps {
  variant: MotionVariant;
  switching: boolean;
  state: PlayerState;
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
  onTogglePlay: () => void;
  onSeek: (t: number) => void;
  onSeekRelative: (deltaSec: number) => void;
  onSetVolume: (v: number) => void;
  onSetLoop: (l: boolean) => void;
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
  return (
    <motion.div
      ref={drag.popupRef}
      className="mle-popup"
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
  const actions = usePlayerActions();
  const isPlaying = useAtomValue(playerIsActiveAtom);
  const openFocus = useSetAtom(openFocusModeAtom);
  const openWorkDetail = useSetAtom(openWorkDetailAtom);
  const [uiMode, setUiMode] = useAtom(playerUiModeAtom);
  const [switchingUiMode, setSwitchingUiMode] = useState(false);
  const { dockBarSlide, dockBarSwitch, dockPopupScale } = useMotionVariants();

  const workId = state.isFilePlayback ? undefined : state.currentWork?.id;
  const openWorkPage = useCallback(() => {
    if (workId) openWorkDetail(workId);
  }, [openWorkDetail, workId]);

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
            onTogglePlay={actions.togglePlay}
            onNext={actions.nextTrack}
            onPrev={actions.prevTrack}
            onSeek={actions.seek}
            onSwitchToPopup={() => switchUiMode("popup")}
            onOpenFocus={() => openFocus()}
            onOpenWorkPage={openWorkPage}
            onSetVolume={actions.setVolume}
            onStop={actions.stop}
            onRetryError={actions.retryPlayback}
            onDismissError={actions.dismissError}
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
            onTogglePlay={actions.togglePlay}
            onSeek={actions.seek}
            onSeekRelative={actions.seekRelative}
            onSetVolume={actions.setVolume}
            onSetLoop={actions.setLoop}
            onSetChannelSwap={actions.setChannelSwap}
            onSetABPoint={actions.setABPoint}
            onClearABRepeat={actions.clearABRepeat}
            onSetPlaybackRate={actions.setPlaybackRate}
            onNext={actions.nextTrack}
            onPrev={actions.prevTrack}
            onFold={() => switchUiMode("bar")}
            onOpenFocus={() => openFocus()}
            onOpenWorkPage={openWorkPage}
            onRetryError={actions.retryPlayback}
            onDismissError={actions.dismissError}
          />
        )}
      </AnimatePresence>
    </>
  );
}

import WithTooltip from "../../shared/ui/tooltip/WithTooltip";
import { I } from "../../shared/ui/Icon";
import IconButton from "../../shared/ui/IconButton";
import ToolButton from "../../shared/ui/ToolButton";
import { useAtomValue, useSetAtom } from "jotai";
import { activeModalAtom } from "../../shared/model/activeModalAtom";
import { appModeAtom, setAppModeAtom } from "../../entities/navigation/model/appRouteStore";
import {
  playerIsActiveAtom,
  playerStatusAtom,
  playingTrackTitleAtom,
  playingWorkIdAtom,
} from "../../entities/player/model/atoms";
import { openWorkPageAtom } from "../../entities/work/model/navigationActions";
import type { PlaybackStatus } from "../../entities/player/model/playerCoreState";
import { cn } from "../../shared/lib/cn";
import { SHORTCUTS } from "../../shared/lib/shortcuts";
import { useCommandPaletteShortcut } from "../../features/palette/model/useCommandPaletteShortcut";
import { useScanEntryStatus } from "../../features/scan/model/useScanEntryStatus";
import ScanEntryButton from "./ScanEntryButton";

function PulseDot({ status }: { status: PlaybackStatus }) {
  return (
    <span
      className={cn("dot", status === "playing" && "is-playing", status === "error" && "is-error")}
    />
  );
}

export default function TopBar() {
  const setActiveModal = useSetAtom(activeModalAtom);
  const { ring, unseen } = useScanEntryStatus();
  const mode = useAtomValue(appModeAtom);
  const setAppMode = useSetAtom(setAppModeAtom);
  const isPlaying = useAtomValue(playerIsActiveAtom);
  const playingTrack = useAtomValue(playingTrackTitleAtom);
  const playerStatus = useAtomValue(playerStatusAtom);
  const playingWorkId = useAtomValue(playingWorkIdAtom);
  const openWorkPage = useSetAtom(openWorkPageAtom);
  const pulseLabel =
    playerStatus === "error" ? "再生エラー" : playerStatus === "playing" ? "再生中" : "一時停止中";

  useCommandPaletteShortcut();
  const canSearch =
    mode === "library" || mode === "workPage" || mode === "files" || mode === "playlist";

  return (
    <header className="mll-bar">
      <div className="mll-bar__brand">
        <div className="mll-bar__mark">m</div>
        <div className="mll-bar__name">mimimilli</div>
      </div>

      {isPlaying && playingTrack && (
        <>
          <div className="mll-bar__divider" />
          {playingWorkId ? (
            <WithTooltip content="作品ページ">
              <button
                type="button"
                className="mll-bar__pulse is-link"
                aria-label={`${pulseLabel}: ${playingTrack}`}
                onClick={() => openWorkPage(playingWorkId)}
              >
                <PulseDot status={playerStatus} />
                <span className="lbl">{playingTrack}</span>
              </button>
            </WithTooltip>
          ) : (
            <WithTooltip content={pulseLabel}>
              <div className="mll-bar__pulse">
                <PulseDot status={playerStatus} />
                <span className="lbl">{playingTrack}</span>
              </div>
            </WithTooltip>
          )}
        </>
      )}

      <div className="mll-bar__spacer" />

      {canSearch && (
        <ToolButton icon={I.search} onClick={() => setActiveModal({ kind: "palette" })}>
          検索
          <span className="kbd">{SHORTCUTS.openPalette.keys.join(" ")}</span>
        </ToolButton>
      )}

      <ToolButton
        icon={I.folder}
        active={mode === "files"}
        onClick={() => setAppMode(mode === "files" ? "library" : "files")}
      >
        ファイル
      </ToolButton>
      <ScanEntryButton
        ring={ring}
        unseen={unseen}
        onOpen={() => setActiveModal({ kind: "scan" })}
      />
      <IconButton
        size="md"
        icon={I.cog}
        label="設定"
        onClick={() => setActiveModal({ kind: "settings" })}
      />
    </header>
  );
}

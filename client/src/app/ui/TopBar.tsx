import WithTooltip from "../../shared/ui/tooltip/WithTooltip";
import { useEffect, useRef, useState } from "react";
import { NO_AUTOFILL_PROPS } from "../../shared/ui/noAutofill";
import { I } from "../../shared/ui/Icon";
import IconButton from "../../shared/ui/IconButton";
import ToolButton from "../../shared/ui/ToolButton";
import { useAtomValue, useSetAtom } from "jotai";
import { activeModalAtom } from "../../shared/model/activeModalAtom";
import { useLibraryNavigation } from "../../features/library/model/useLibraryNavigation";
import { appModeAtom, setAppModeAtom } from "../../entities/navigation/model/appRouteStore";
import {
  playerIsActiveAtom,
  playerStatusAtom,
  playingTrackTitleAtom,
  playingWorkIdAtom,
} from "../../entities/player/model/atoms";
import { openWorkDetailAtom } from "../../entities/work/model/navigationActions";
import type { PlaybackStatus } from "../../entities/player/model/playerCoreState";
import { cn } from "../../shared/lib/cn";
import { resolveFocusReturnTarget } from "../../shared/ui/layer/focusReturnTarget";
import { hasDialogLayer } from "../../shared/ui/layer/layerDom";
import { useScanEntryStatus } from "../../features/scan/model/useScanEntryStatus";
import ScanEntryButton from "./ScanEntryButton";

function PulseDot({ status, label }: { status: PlaybackStatus; label: string }) {
  return (
    <span
      className={cn("dot", status === "playing" && "is-playing", status === "error" && "is-error")}
      role="img"
      aria-label={label}
    />
  );
}

export default function TopBar() {
  const setActiveModal = useSetAtom(activeModalAtom);
  const { ring, unseen } = useScanEntryStatus();
  const mode = useAtomValue(appModeAtom);
  const setAppMode = useSetAtom(setAppModeAtom);
  const nav = useLibraryNavigation();
  const onSearchChange = nav.setSearchQuery;
  const searchQuery = nav.foldersStatus === "ready" ? nav.view.q : "";
  // 一覧が来るまでは検索の行き先（その一覧か「すべて」か）が決まらないので入力させない
  const isSearchDisabled = nav.foldersStatus !== "ready" || mode === "files";
  const isPlaying = useAtomValue(playerIsActiveAtom);
  const playingTrack = useAtomValue(playingTrackTitleAtom);
  const playerStatus = useAtomValue(playerStatusAtom);
  const playingWorkId = useAtomValue(playingWorkIdAtom);
  const openWorkDetail = useSetAtom(openWorkDetailAtom);
  const pulseLabel =
    playerStatus === "error" ? "再生エラー" : playerStatus === "playing" ? "再生中" : "一時停止中";

  const placeholder = "ライブラリを検索（タイトル · CV · タグ · RJ ...）";

  // 検索入力はローカル draft を即時表示し、親への通知は IME composition 中は保留する
  // （composition 中間文字列でのリクエスト乱発を防ぐ）
  const [draft, setDraft] = useState(searchQuery);
  const composingRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // Escapeで空欄からblurするとき、直前にフォーカスしていた要素へ戻すための記憶。
  // フォーカスは検索欄へ移った時点ですでに切り替わっているため、
  // FocusEvent.relatedTarget（移る前にフォーカスしていた要素）から取る。
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // クリアボタンやナビゲーション復元など、親側の値が外部要因で変わったときは draft を追従させる
  useEffect(() => {
    setDraft(searchQuery);
  }, [searchQuery]);

  // ⌘K / Ctrl+K で検索ボックスへ移す。グループ値の検索欄以外ではテキスト入力を横取りしない。
  useEffect(() => {
    if (mode !== "library" && mode !== "workDetail") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey)) return;
      if (hasDialogLayer()) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      const isEditable =
        target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;
      if (
        isEditable &&
        target !== searchInputRef.current &&
        !target?.closest("[data-search-shortcut-scope]")
      )
        return;
      e.preventDefault();
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mode]);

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
                onClick={() => openWorkDetail(playingWorkId)}
              >
                <PulseDot status={playerStatus} label={pulseLabel} />
                <span className="lbl">{playingTrack}</span>
              </button>
            </WithTooltip>
          ) : (
            <WithTooltip content={pulseLabel}>
              <div className="mll-bar__pulse">
                <PulseDot status={playerStatus} label={pulseLabel} />
                <span className="lbl">{playingTrack}</span>
              </div>
            </WithTooltip>
          )}
        </>
      )}

      <div className="mll-bar__spacer" />

      {(mode === "library" || mode === "workDetail" || mode === "files") && (
        <div className="mll-bar__search">
          <I.search size={13} />
          <input
            {...NO_AUTOFILL_PROPS}
            ref={searchInputRef}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (!composingRef.current) onSearchChange(e.target.value);
            }}
            onFocus={(e) => {
              previousFocusRef.current = resolveFocusReturnTarget(e.relatedTarget);
            }}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              composingRef.current = false;
              onSearchChange(e.currentTarget.value);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;

              if (e.key === "Enter") {
                // 作品詳細から確定したら検索結果（ライブラリ）へ移る
                if (mode === "workDetail") {
                  e.preventDefault();
                  setAppMode("library");
                }
                return;
              }

              if (e.key !== "Escape") return;
              // 一段だけ閉じる: 値があればクリアに留め、空のときだけblurして直前の
              // フォーカスへ戻す
              e.preventDefault();
              if (draft) {
                setDraft("");
                onSearchChange("");
                return;
              }
              e.currentTarget.blur();
              previousFocusRef.current?.focus();
            }}
            placeholder={placeholder}
            disabled={isSearchDisabled}
          />
          {draft ? (
            <IconButton
              size="sm"
              icon={I.x}
              label="検索をクリア"
              onClick={() => {
                setDraft("");
                onSearchChange("");
              }}
            />
          ) : (
            <span className="kbd">⌘K</span>
          )}
        </div>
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

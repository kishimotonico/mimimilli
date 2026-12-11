import { useRef, useState, type ReactNode } from "react";
import { Menu } from "@ark-ui/react/menu";
import type { ItemRef, ResolvedTrack, Work } from "@mimimilli/shared";
import { AddToPlaylistSubMenu } from "../../../entities/playlist/ui/AddToPlaylistSubMenu";
import {
  usePlaylistAddFlow,
  type PlaylistAddFlow,
} from "../../../entities/playlist/ui/usePlaylistAddFlow";
import { MENU_SEPARATOR_CLASS } from "../../../shared/ui/menu/menuStyles";
import { useTrackDrag } from "./useTrackDrag";
import { I } from "../../../shared/ui/Icon";
import {
  MenuPopup,
  MotionContextMenu,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../../shared/ui/menu/MotionMenu";
import { EnqueueMenuItems } from "../../../shared/ui/menu/EnqueueMenuItems";
import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import { formatTime } from "../../../shared/lib/format";
import { formatTrackDuration, trackDurationAriaLabel } from "../../../shared/lib/trackDuration";
import { cn } from "../../../shared/lib/cn";
import {
  getNextGridIndex,
  isGridArrowKey,
  LIST_ARROW_KEYS,
} from "../../../shared/lib/gridNavigation";

const MORE_TEXT = "その他の操作";

/** トラック行の …。行のボタンの中には置けないので、行の右端に重ねる */
function TrackMoreMenu({
  onEnqueue,
  playlistRefs,
  playlistFlow,
}: {
  onEnqueue: (at: "next" | "end") => void;
  playlistRefs: readonly ItemRef[];
  playlistFlow: PlaylistAddFlow;
}) {
  const menu = useMotionMenu({ positioning: { placement: "bottom-end" } });
  return (
    <MotionMenuRoot handle={menu}>
      <MotionMenuTrigger>
        <WithTooltip content={MORE_TEXT}>
          <button
            type="button"
            tabIndex={-1}
            aria-label={MORE_TEXT}
            className="mle-icbtn mle-prv__trkmore"
          >
            <I.more size={15} />
          </button>
        </WithTooltip>
      </MotionMenuTrigger>
      <MenuPopup aria-label={MORE_TEXT}>
        <EnqueueMenuItems onEnqueue={onEnqueue} />
        <Menu.Separator className={MENU_SEPARATOR_CLASS} />
        <AddToPlaylistSubMenu
          refs={playlistRefs}
          onAdd={playlistFlow.add}
          onNewPlaylist={playlistFlow.requestNew}
        />
      </MenuPopup>
    </MotionMenuRoot>
  );
}

interface WorkTrackListProps {
  /** トラック行をドラッグするときのプレビューと、運ぶ作品 */
  work: Pick<Work, "id" | "title" | "cover">;
  tracks: ResolvedTrack[];
  isPlayable: boolean;
  playingTrackId: string | null;
  isPlaybackActive?: boolean;
  hasResume: boolean;
  resumeTrackId: string | null;
  resumeOffsetSec: number;
  onPlay: (trackId: string) => void;
  /** 単独のトラックとしてキューへ入れる */
  onEnqueue: (trackId: string, at: "next" | "end") => void;
  /** 一覧の上に置く見出し。右ペインは区切り線つき、作品ページは貼り付く帯を渡す */
  heading: ReactNode;
}

export function WorkTrackList({
  work,
  tracks,
  isPlayable,
  playingTrackId,
  isPlaybackActive,
  hasResume,
  resumeTrackId,
  resumeOffsetSec,
  onPlay,
  onEnqueue,
  heading,
}: WorkTrackListProps) {
  // roving tabindexの現在位置。トラックに「選択」概念は無いため、初期値は再生中の
  // トラック（無ければ先頭）。フォーカス移動のたびにonFocusで更新する。
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(
      0,
      tracks.findIndex((track) => track.id === playingTrackId),
    ),
  );
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const contextMenu = useMotionMenu({ positioning: { placement: "bottom-start", gutter: 2 } });
  const [contextTrackId, setContextTrackId] = useState<string | null>(null);
  const tracksRef = useRef<HTMLDivElement>(null);
  useTrackDrag(tracksRef, work, isPlayable, tracks);
  const playlistFlow = usePlaylistAddFlow();
  const trackRef = (trackId: string): ItemRef => ({ kind: "track", workId: work.id, trackId });

  if (tracks.length === 0) {
    return (
      <section className="mle-prv__tracksec">
        {heading}
        <p className="mle-prv__none">トラックなし</p>
      </section>
    );
  }

  return (
    <section className="mle-prv__tracksec">
      {heading}
      <MotionContextMenu
        handle={contextMenu}
        resolveTarget={(event) => {
          const row =
            event.target instanceof Element ? event.target.closest("[data-track-id]") : null;
          const id = row?.getAttribute("data-track-id") ?? null;
          if (id === null || !isPlayable) return false;
          setContextTrackId(id);
          return true;
        }}
        returnFocusTo={() =>
          rowRefs.current[tracks.findIndex((t) => t.id === contextTrackId)] ?? null
        }
        menu={
          <MenuPopup aria-label="トラック">
            <EnqueueMenuItems
              onEnqueue={(at) => contextTrackId !== null && onEnqueue(contextTrackId, at)}
            />
            <Menu.Separator className={MENU_SEPARATOR_CLASS} />
            <AddToPlaylistSubMenu
              refs={contextTrackId === null ? [] : [trackRef(contextTrackId)]}
              onAdd={playlistFlow.add}
              onNewPlaylist={playlistFlow.requestNew}
            />
          </MenuPopup>
        }
      >
        <div ref={tracksRef} className="mle-prv__tracks">
          {tracks.map((tr, i) => {
            const isNowPlaying = playingTrackId === tr.id;
            return (
              <div
                key={tr.id}
                data-track-id={tr.id}
                className={cn(
                  "group mle-prv__trkrow",
                  contextMenu.open && contextTrackId === tr.id && "is-menu-open",
                )}
              >
                <button
                  type="button"
                  ref={(el) => {
                    rowRefs.current[i] = el;
                  }}
                  className={cn(
                    "mle-prv__trk",
                    isNowPlaying && "is-now",
                    hasResume && resumeTrackId === tr.id && "is-resume",
                    !isPlayable && "is-disabled",
                  )}
                  disabled={!isPlayable}
                  tabIndex={i === activeIndex ? 0 : -1}
                  aria-label={`${tr.title}を再生`}
                  // 行全体がトラックの再生操作（トラックに「選択」概念は持たせない）。
                  // 右端の … は兄弟の別ボタンで、この行の右端に重ねる。
                  onClick={() => {
                    if (isPlayable) onPlay(tr.id);
                  }}
                  onFocus={() => setActiveIndex(i)}
                  onKeyDown={(event) => {
                    if (!isGridArrowKey(event.key, LIST_ARROW_KEYS)) return;
                    event.preventDefault();
                    const nextIndex = getNextGridIndex(i, event.key, 1, tracks.length);
                    if (nextIndex === i) return;
                    rowRefs.current[nextIndex]?.focus();
                  }}
                >
                  <span className="num">{String(i + 1).padStart(2, "0")}</span>
                  <span className="name">
                    <span className="title" title={tr.title}>
                      {tr.title}
                    </span>
                    {hasResume && resumeTrackId === tr.id && (
                      <span className="resume">再開 {formatTime(resumeOffsetSec) ?? "--:--"}</span>
                    )}
                  </span>
                  <span className="dur" aria-label={trackDurationAriaLabel(tr.durationKind)}>
                    {formatTrackDuration(tr)}
                  </span>
                  <div className="src">
                    {isNowPlaying ? (
                      <span
                        className="mle-icbtn inline-flex items-center gap-[1px] text-acc"
                        aria-hidden="true"
                      >
                        {[6, 10, 8].map((height, barIndex) => (
                          <span
                            key={height}
                            className={cn(
                              "block w-[2px] origin-bottom rounded-[1px] bg-current transition-opacity duration-150 group-focus-within:opacity-0 group-hover:opacity-0 [@media(hover:none)]:opacity-0 motion-reduce:animate-none",
                              isPlaybackActive &&
                                "motion-safe:animate-[mll-eq-bar_840ms_ease-in-out_infinite]",
                            )}
                            style={{ height, animationDelay: `${barIndex * 120}ms` }}
                          />
                        ))}
                      </span>
                    ) : (
                      // … を重ねる右端の列の幅を保つ
                      <span className="mle-icbtn" aria-hidden="true" />
                    )}
                  </div>
                </button>
                {isPlayable && (
                  <TrackMoreMenu
                    onEnqueue={(at) => onEnqueue(tr.id, at)}
                    playlistRefs={[trackRef(tr.id)]}
                    playlistFlow={playlistFlow}
                  />
                )}
              </div>
            );
          })}
        </div>
      </MotionContextMenu>
      {playlistFlow.dialog}
    </section>
  );
}

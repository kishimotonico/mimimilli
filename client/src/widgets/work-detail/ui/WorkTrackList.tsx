import { useRef, useState, type ReactNode } from "react";
import type { ResolvedTrack } from "@mimimilli/shared";
import { I } from "../../../shared/ui/Icon";
import { formatTime } from "../../../shared/lib/format";
import { formatTrackDuration, trackDurationAriaLabel } from "../../../shared/lib/trackDuration";
import { cn } from "../../../shared/lib/cn";
import {
  getNextGridIndex,
  isGridArrowKey,
  LIST_ARROW_KEYS,
} from "../../../shared/lib/gridNavigation";

interface WorkTrackListProps {
  tracks: ResolvedTrack[];
  isPlayable: boolean;
  playingTrackId: string | null;
  isPlaybackActive?: boolean;
  hasResume: boolean;
  resumeTrackId: string | null;
  resumeOffsetSec: number;
  onPlay: (trackId: string) => void;
  /** 一覧の上に置く見出し。右ペインは区切り線つき、作品ページは貼り付く帯を渡す */
  heading: ReactNode;
}

export function WorkTrackList({
  tracks,
  isPlayable,
  playingTrackId,
  isPlaybackActive,
  hasResume,
  resumeTrackId,
  resumeOffsetSec,
  onPlay,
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
      <div className="mle-prv__tracks">
        {tracks.map((tr, i) => {
          const isNowPlaying = playingTrackId === tr.id;
          return (
            <button
              type="button"
              key={tr.id}
              ref={(el) => {
                rowRefs.current[i] = el;
              }}
              className={cn(
                "group mle-prv__trk",
                isNowPlaying && "is-now",
                hasResume && resumeTrackId === tr.id && "is-resume",
                !isPlayable && "is-disabled",
              )}
              disabled={!isPlayable}
              tabIndex={i === activeIndex ? 0 : -1}
              aria-label={`${tr.title}を再生`}
              // 行全体がトラックの再生操作。右端のアイコンは補助的な視覚ヒントで、
              // 独立したボタンではない（トラックに「選択」概念は持たせない）。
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
                          "block w-[2px] origin-bottom rounded-[1px] bg-current motion-reduce:animate-none",
                          isPlaybackActive &&
                            "motion-safe:animate-[mll-eq-bar_840ms_ease-in-out_infinite]",
                        )}
                        style={{ height, animationDelay: `${barIndex * 120}ms` }}
                      />
                    ))}
                  </span>
                ) : (
                  <span
                    className="mle-icbtn opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                    aria-hidden="true"
                  >
                    <I.play size={11} />
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

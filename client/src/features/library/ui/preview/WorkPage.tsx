import { useEffect, useRef, useState } from "react";
import { useSetAtom } from "jotai";
import type { NormalizedTag, Work } from "@mimimilli/shared";
import { openPathInFilesAtom } from "../../../../entities/file-system/model/navigationAtoms";
import type {
  BookmarkWorkMutation,
  UnregisterWorkMutation,
} from "../../../../entities/work/model/workMutations";
import CoverImg from "../../../../entities/work/ui/CoverImg";
import { selectFixedCoverThumbnailWidth } from "../../../../entities/work/ui/coverThumbnailWidth";
import { getWorkStatusLabel } from "../../../../entities/work/workStatusLabel";
import { cn } from "../../../../shared/lib/cn";
import Button from "../../../../shared/ui/Button";
import { I } from "../../../../shared/ui/Icon";
import { useWorkPlayback, type WorkPlayback } from "./useWorkPlayback";
import { useWorkPlayHistoryClear } from "./useWorkPlayHistoryClear";
import { useWorkUnregisterConfirm } from "./useWorkUnregisterConfirm";
import { workTitleScale } from "./workTitleScale";
import { WorkHeroCover } from "./WorkHeroCover";
import { WorkInfoPanel } from "./WorkInfoPanel";
import { WorkPageActions } from "./WorkPageActions";
import { WorkPlayButton } from "./WorkPlayButton";
import { WorkStatusWarnings } from "./WorkStatusWarnings";
import { WorkSummaryRow } from "./WorkSummaryRow";
import { WorkTags } from "./WorkTags";
import { WorkTrackList } from "./WorkTrackList";

const BAND_COVER_PX = 26;

interface WorkPageProps {
  work: Work;
  playingTrackIndex: number | null;
  isPlaybackActive?: boolean;
  bookmarkMutation: BookmarkWorkMutation;
  deleteMutation: UnregisterWorkMutation;
  /** タグチップクリック時のハンドラ（絞り込み遷移。ADR-0013） */
  onTagClick: (tag: NormalizedTag, opts: { ctrlKey: boolean; metaKey: boolean }) => void;
  /** 表示中の作品が再生中の作品と一致するときだけ渡す。「再生画面へ」ボタンを表示する */
  onGoToPlayingScreen?: () => void;
  /**
   * 解除の確定時に呼び、解除が成功したあとの振る舞いを返す（一覧の選択を外す、フォーカスを移す、など）。
   * 確定時に決めておくこと（移し先など）は呼び出し側が持つ
   */
  prepareUnregister: (workId: string) => () => void;
}

/** 作品ページ（/work/:id）。ヒーローの下に、トラックと情報欄を同時に見せる。 */
export function WorkPage({
  work,
  playingTrackIndex,
  isPlaybackActive,
  bookmarkMutation,
  deleteMutation,
  onTagClick,
  onGoToPlayingScreen,
  prepareUnregister,
}: WorkPageProps) {
  const playback = useWorkPlayback(work, playingTrackIndex, isPlaybackActive);
  const historyClear = useWorkPlayHistoryClear(work, playback.isLoaded);
  const openPathInFiles = useSetAtom(openPathInFilesAtom);
  const unregister = useWorkUnregisterConfirm({ work, deleteMutation, prepareUnregister });
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const statusLabel = getWorkStatusLabel(work.status);
  const openFiles = () => openPathInFiles({ path: work.physicalPath, root: playback.rootFolder });

  return (
    <div ref={setScrollRoot} className="mle-wp">
      <div className="mle-wp__col">
        <div className="mle-prv__hero">
          <WorkHeroCover work={work} playback={playback} size={220} />
          <div className="mle-prv__meta">
            {statusLabel && (
              <div className="mle-prv__kicker">
                <span className="warn">
                  <I.err size={11} /> {statusLabel}
                </span>
              </div>
            )}
            <div className="mle-prv__title-row">
              <h1 className={cn("mle-prv__title", `is-${workTitleScale(work.title)}`)}>
                {work.title}
              </h1>
            </div>
            <WorkSummaryRow work={work} trackCount={playback.tracks.length} />
            <WorkTags work={work} onTagClick={onTagClick} />
            <WorkPageActions
              work={work}
              bookmarkMutation={bookmarkMutation}
              onOpenFiles={openFiles}
              onClearHistory={historyClear.clear}
              canClearHistory={historyClear.canClear}
              onUnregister={unregister.request}
            >
              {playback.isLoaded && onGoToPlayingScreen && (
                <Button variant="ghost" icon={I.audio} onClick={onGoToPlayingScreen}>
                  再生画面へ
                </Button>
              )}
            </WorkPageActions>
          </div>
        </div>

        <WorkStatusWarnings work={work} onDelete={unregister.request} onOpenFiles={openFiles} />

        <div className="mle-wp__lower">
          <WorkTrackList
            heading={<WorkTrackBand work={work} playback={playback} scrollRoot={scrollRoot} />}
            tracks={playback.tracks}
            isPlayable={playback.isPlayable}
            playingTrackIndex={playingTrackIndex}
            isPlaybackActive={isPlaybackActive}
            hasResume={playback.hasResume}
            resumeTrackId={playback.resumeTrackId}
            resumeOffsetSec={playback.resumeOffsetSec}
            onPlay={playback.play}
          />
          <WorkInfoPanel work={work} />
        </div>
      </div>
      {unregister.dialog}
    </div>
  );
}

interface WorkTrackBandProps {
  work: Work;
  playback: WorkPlayback;
  scrollRoot: HTMLElement | null;
}

/** 「トラック」の見出し。スクロールで画面上端に貼り付き、貼り付いている間は小さなカバーと再生ボタンを出す。
 *  見出しの右は空けておく。 */
function WorkTrackBand({ work, playback, scrollRoot }: WorkTrackBandProps) {
  const bandRef = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);

  useEffect(() => {
    const band = bandRef.current;
    if (!scrollRoot || !band) return;
    const update = () => {
      setIsStuck(
        scrollRoot.scrollTop > 0 &&
          band.getBoundingClientRect().top - scrollRoot.getBoundingClientRect().top < 1,
      );
    };
    update();
    const resizeObserver = new ResizeObserver(update);
    scrollRoot.addEventListener("scroll", update, { passive: true });
    resizeObserver.observe(scrollRoot);
    resizeObserver.observe(band);
    return () => {
      scrollRoot.removeEventListener("scroll", update);
      resizeObserver.disconnect();
    };
  }, [scrollRoot]);

  return (
    <div ref={bandRef} className={cn("mle-wp__band", isStuck && "is-stuck")}>
      {isStuck && (
        <div className="mle-wp__band-cover">
          <CoverImg
            id={work.id}
            title={work.title}
            cover={work.cover}
            size={BAND_COVER_PX}
            radius={4}
            requestWidth={selectFixedCoverThumbnailWidth(BAND_COVER_PX, window.devicePixelRatio)}
          />
        </div>
      )}
      <span className="mle-wp__band-label">トラック</span>
      <span className="mle-wp__band-rule" />
      {isStuck && (
        <div className="mle-wp__band-play">
          <WorkPlayButton
            hasResume={playback.hasResume}
            isPlayable={playback.isPlayable}
            isLoaded={playback.isLoaded}
            isPlaying={playback.isPlaying}
            resumeTime={playback.resumeTime}
            onPlayFromStart={() => playback.play(0)}
            onResume={playback.resume}
            onTogglePlay={playback.togglePlay}
          />
        </div>
      )}
    </div>
  );
}

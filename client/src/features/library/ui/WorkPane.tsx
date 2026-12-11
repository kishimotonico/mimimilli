import { useSetAtom } from "jotai";
import type { NormalizedTag, Work } from "@mimimilli/shared";
import { openWorkInFilesAtom } from "../../../entities/file-system/model/navigationAtoms";
import type {
  BookmarkWorkMutation,
  UnregisterWorkMutation,
} from "../../../entities/work/model/workMutations";
import { getWorkStatusLabel } from "../../../entities/work/workStatusLabel";
import { cn } from "../../../shared/lib/cn";
import Button from "../../../shared/ui/Button";
import { I } from "../../../shared/ui/Icon";
import { useWorkPlayback } from "../../../widgets/work-detail/ui/useWorkPlayback";
import { useWorkUnregisterConfirm } from "../../../widgets/work-detail/ui/useWorkUnregisterConfirm";
import { workTitleScale } from "../../../widgets/work-detail/ui/workTitleScale";
import {
  WorkBookmarkButton,
  WorkBookmarkError,
} from "../../../widgets/work-detail/ui/WorkBookmarkButton";
import { WorkHeroCover } from "../../../widgets/work-detail/ui/WorkHeroCover";
import { WorkStatusWarnings } from "../../../widgets/work-detail/ui/WorkStatusWarnings";
import { WorkSummaryRow } from "../../../widgets/work-detail/ui/WorkSummaryRow";
import { WorkTags } from "../../../widgets/work-detail/ui/WorkTags";
import { WorkTrackList } from "../../../widgets/work-detail/ui/WorkTrackList";

interface WorkPaneProps {
  work: Work;
  playingTrackId: string | null;
  isPlaybackActive?: boolean;
  bookmarkMutation: BookmarkWorkMutation;
  deleteMutation: UnregisterWorkMutation;
  /** タグチップクリック時のハンドラ（絞り込み遷移。ADR-0013） */
  onTagClick: (tag: NormalizedTag, opts: { ctrlKey: boolean; metaKey: boolean }) => void;
  /** 作品ページ（/work/:id）へ移る */
  onOpenWorkPage: () => void;
  /**
   * 解除の確定時に呼び、解除が成功したあとの振る舞いを返す（一覧の選択を外す、フォーカスを移す、など）。
   * 確定時に決めておくこと（移し先など）は呼び出し側が持つ
   */
  prepareUnregister: (workId: string) => () => void;
}

/** ライブラリ右ペインの作品プレビュー。見るだけで、編集の操作は作品ページにある。 */
export function WorkPane({
  work,
  playingTrackId,
  isPlaybackActive,
  bookmarkMutation,
  deleteMutation,
  onTagClick,
  onOpenWorkPage,
  prepareUnregister,
}: WorkPaneProps) {
  const playback = useWorkPlayback(work, playingTrackId, isPlaybackActive);
  const openWorkInFiles = useSetAtom(openWorkInFilesAtom);
  const unregister = useWorkUnregisterConfirm({ work, deleteMutation, prepareUnregister });
  const statusLabel = getWorkStatusLabel(work.status);

  return (
    <div className="mle-prv__body">
      <div className="mle-prv__hero">
        <WorkHeroCover work={work} playback={playback} size={140} />
        <div className="mle-prv__meta">
          {statusLabel && (
            <div className="mle-prv__kicker">
              <span className="warn">
                <I.err size={11} /> {statusLabel}
              </span>
            </div>
          )}
          <h2 className={cn("mle-prv__title", `is-${workTitleScale(work.title)}`)}>
            <button
              type="button"
              className="mle-prv__title-link"
              title={work.title}
              onClick={onOpenWorkPage}
            >
              {work.title}
            </button>
          </h2>
          <WorkSummaryRow work={work} trackCount={playback.tracks.length} />
          <WorkTags work={work} onTagClick={onTagClick} />
          <div className="mle-prv__actions">
            <WorkBookmarkButton work={work} bookmarkMutation={bookmarkMutation} />
            <Button variant="ghost" size="sm" icon={I.arrowUR} onClick={onOpenWorkPage}>
              作品ページ
            </Button>
          </div>
          <WorkBookmarkError bookmarkMutation={bookmarkMutation} />
        </div>
      </div>

      <WorkStatusWarnings
        work={work}
        surface="pane"
        onDelete={unregister.request}
        onOpenFiles={() =>
          openWorkInFiles({
            relativePath: work.relativePath,
            status: work.status,
            placementKind: work.placementKind,
          })
        }
      />

      <WorkTrackList
        work={work}
        heading={
          <div className="mle-sect">
            <span>トラック</span>
            <div className="mle-sect__rule" />
          </div>
        }
        tracks={playback.tracks}
        isPlayable={playback.isPlayable}
        playingTrackId={playingTrackId}
        isPlaybackActive={isPlaybackActive}
        hasResume={playback.hasResume}
        resumeTrackId={playback.resumeTrackId}
        resumeOffsetSec={playback.resumeOffsetSec}
        onPlay={playback.playTrack}
        onEnqueue={playback.enqueueTrack}
      />
      {unregister.dialog}
    </div>
  );
}

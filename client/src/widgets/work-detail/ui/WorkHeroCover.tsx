import { useState } from "react";
import { AnimatePresence } from "motion/react";
import type { Work } from "@mimimilli/shared";
import CoverImg from "../../../entities/work/ui/CoverImg";
import { getCoverImageUrl } from "../../../entities/work/api";
import { selectFixedCoverThumbnailWidth } from "../../../entities/work/ui/coverThumbnailWidth";
import { resumeProgressBarWidth } from "../../../entities/work/resumeProgress";
import Lightbox from "../../../shared/ui/dialog/Lightbox";
import type { WorkPlayback } from "./useWorkPlayback";
import { WorkPlayButton } from "./WorkPlayButton";

interface WorkHeroCoverProps {
  work: Work;
  playback: WorkPlayback;
  /** カバーの一辺（px）。右ペインは140、作品ページは220 */
  size: number;
}

/** カバー（クリックで拡大、再開位置の帯つき）とその下の再生スプリットボタン。 */
export function WorkHeroCover({ work, playback, size }: WorkHeroCoverProps) {
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const { resumeProgressRatio } = playback;
  const cover = (
    <CoverImg
      id={work.id}
      title={work.title}
      cover={work.cover}
      size={size}
      radius={6}
      requestWidth={selectFixedCoverThumbnailWidth(size, window.devicePixelRatio)}
    />
  );

  return (
    <div className="mle-prv__coverwrap" style={{ width: size }}>
      <div className="mle-prv__cover" style={{ width: size, height: size }}>
        {work.cover ? (
          <button
            type="button"
            className="block h-full w-full cursor-zoom-in p-0"
            aria-label="カバー画像を拡大表示"
            onClick={() => setIsLightboxOpen(true)}
          >
            {cover}
          </button>
        ) : (
          cover
        )}
        {resumeProgressRatio !== null && (
          <div
            className="mle-prv__cover-progress"
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- ネイティブ<progress>はトラック/フィル色をクロスブラウザで自由に塗れないため、カバー画像に重ねる帯はdiv+role="progressbar"で実装する
            role="progressbar"
            aria-label="再開位置"
            aria-valuenow={Math.round(resumeProgressRatio * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="mle-prv__cover-progress-fill"
              style={{ width: resumeProgressBarWidth(resumeProgressRatio) }}
            />
          </div>
        )}
      </div>
      <WorkPlayButton
        hasResume={playback.hasResume}
        isPlayable={playback.isPlayable}
        isLoaded={playback.isLoaded}
        isPlaying={playback.isPlaying}
        resumeTime={playback.resumeTime}
        onPlayFromStart={playback.playFromStart}
        onResume={playback.resume}
        onTogglePlay={playback.togglePlay}
        onEnqueue={playback.enqueueWork}
      />
      <AnimatePresence>
        {isLightboxOpen && work.cover && (
          <Lightbox
            src={getCoverImageUrl(work.id, work.cover.version)}
            alt={work.title}
            onClose={() => setIsLightboxOpen(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

import CoverImg from "../../../entities/work/ui/CoverImg";
import { selectFixedCoverThumbnailWidth } from "../../../entities/work/ui/coverThumbnailWidth";
import { I } from "../../../shared/ui/Icon";
import type { NowPlaying } from "../../../entities/player/model/nowPlaying";

interface PlaybackArtworkProps {
  now: Pick<NowPlaying, "kind" | "work">;
  size: number;
  radius: number;
  fit?: "fixed" | "fill";
  objectFit?: "cover" | "contain";
  requestWidth?: number;
}

export default function PlaybackArtwork({
  now,
  size,
  radius,
  fit = "fixed",
  objectFit,
  requestWidth,
}: PlaybackArtworkProps) {
  if (now.kind === "file") {
    return (
      <div
        className="grid place-items-center bg-paper-2 text-ink-3"
        style={
          fit === "fill"
            ? { width: "100%", height: "100%", borderRadius: radius }
            : { width: size, height: size, borderRadius: radius }
        }
        aria-hidden
      >
        <I.audio size={Math.round(size * 0.38)} />
      </div>
    );
  }

  if (!now.work) return null;

  return (
    <CoverImg
      id={now.work.id}
      title={now.work.title}
      cover={now.work.cover}
      size={size}
      radius={radius}
      fit={fit}
      objectFit={objectFit}
      requestWidth={requestWidth ?? selectFixedCoverThumbnailWidth(size, window.devicePixelRatio)}
    />
  );
}

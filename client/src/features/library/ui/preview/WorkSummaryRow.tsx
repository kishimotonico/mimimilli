import type { Work } from "@mimimilli/shared";
import { formatDuration } from "../../../../shared/lib/format";

interface WorkSummaryRowProps {
  work: Work;
  trackCount: number;
}

/** 「N トラック · 総時間」の1行。 */
export function WorkSummaryRow({ work, trackCount }: WorkSummaryRowProps) {
  const hasDuration = work.totalDurationSec !== null && work.totalDurationSec > 0;
  if (trackCount === 0 && !hasDuration) return null;
  return (
    <div className="mle-prv__row">
      {trackCount > 0 && <span>{trackCount} トラック</span>}
      <span className="dot">·</span>
      <span>
        {work.totalDurationSec !== null
          ? (formatDuration(work.totalDurationSec) ?? "--:--")
          : "--:--"}
      </span>
    </div>
  );
}

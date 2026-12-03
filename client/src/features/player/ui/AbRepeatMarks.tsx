import type { PlayerState } from "../model/usePlayerState";

interface AbRepeatMarksProps {
  abRepeat: PlayerState["abRepeat"];
  duration: number | null;
  /** 印の上に A・B の文字を出す */
  labeled?: boolean;
}

/** シークのトラック上に、A-B リピートの区間と A・B の印を重ねる。トラックを基準に絶対配置する */
export default function AbRepeatMarks({ abRepeat, duration, labeled = false }: AbRepeatMarksProps) {
  if (duration === null || duration <= 0) return null;
  const pct = (t: number | null) => (t === null ? null : Math.min(100, (t / duration) * 100));
  const a = pct(abRepeat.a);
  const b = pct(abRepeat.b);
  return (
    <>
      {a !== null && b !== null && b > a && (
        <div className="mle-ab-range" style={{ left: `${a}%`, width: `${b - a}%` }} aria-hidden />
      )}
      {a !== null && (
        <div className="mle-ab-mark" style={{ left: `${a}%` }} aria-hidden>
          {labeled && <b>A</b>}
        </div>
      )}
      {b !== null && (
        <div className="mle-ab-mark" style={{ left: `${b}%` }} aria-hidden>
          {labeled && <b>B</b>}
        </div>
      )}
    </>
  );
}

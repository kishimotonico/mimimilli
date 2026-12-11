// 再生の記録（続きから・聴了・最後に再生）を出来事の時刻で畳む規則。real/fixture 両adapterが共有する。
// 結果は届いた書き込みの集合だけで決まり、二重・逆順の到着では変わらない（履歴の消去・書き戻しをはさむときを除く）。
// 時刻はどれも shared の storedDateTimeSchema で toISOString の形にそろっている前提で、文字列のまま比べる。
import type { Resume } from "@mimimilli/shared";

export interface PlayRecordState {
  lastPlayedAt: string | null;
  lastCompletedAt: string | null;
  resume: Resume | null;
  /** 続きからを最後に決めた出来事の時刻。聴了で消したときも進む */
  resumeRecordedAt: string | null;
}

/** null はどの時刻よりも古い */
function isAfter(at: string, than: string | null): boolean {
  return than === null || at > than;
}

function latest(at: string, current: string | null): string {
  return isAfter(at, current) ? at : current!;
}

/** 続きからは、今の続きからを決めた時刻より新しいときだけ書く */
export function applyResume(state: PlayRecordState, resume: Resume, at: string): PlayRecordState {
  return isAfter(at, state.resumeRecordedAt) ? { ...state, resume, resumeRecordedAt: at } : state;
}

/** 聴了の日時は新しいほうを残す。続きからは、聴了と同じかそれより前に決まったものだけ消す */
export function applyCompletion(state: PlayRecordState, at: string): PlayRecordState {
  const next = { ...state, lastCompletedAt: latest(at, state.lastCompletedAt) };
  const resumeIsNewer = state.resumeRecordedAt !== null && state.resumeRecordedAt > at;
  return resumeIsNewer ? next : { ...next, resume: null, resumeRecordedAt: at };
}

/** 最後に再生は新しいほうを残す */
export function applyLastPlayed(state: PlayRecordState, at: string): PlayRecordState {
  return { ...state, lastPlayedAt: latest(at, state.lastPlayedAt) };
}

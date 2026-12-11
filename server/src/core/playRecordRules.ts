// 再生の記録（続きから・聴了・最後に再生）を出来事の時刻で畳む規則。real/fixture 両adapterが共有する。
// 結果は届いた書き込みの集合だけで決まり、二重・逆順の到着では変わらない。
import type { Resume } from "@mimimilli/shared";

export interface PlayRecordState {
  lastPlayedAt: string | null;
  lastCompletedAt: string | null;
  resume: Resume | null;
  /** 続きからを最後に決めた出来事の時刻。聴了で消したときも進む */
  resumeRecordedAt: string | null;
}

/** 比べられるよう toISOString の形にそろえる */
function normalize(at: string): string {
  return new Date(at).toISOString();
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
  const time = normalize(at);
  return isAfter(time, state.resumeRecordedAt)
    ? { ...state, resume, resumeRecordedAt: time }
    : state;
}

/** 聴了の日時は新しいほうを残す。続きからは、聴了と同じかそれより前に決まったものだけ消す */
export function applyCompletion(state: PlayRecordState, at: string): PlayRecordState {
  const time = normalize(at);
  const next = { ...state, lastCompletedAt: latest(time, state.lastCompletedAt) };
  const resumeIsNewer = state.resumeRecordedAt !== null && state.resumeRecordedAt > time;
  return resumeIsNewer ? next : { ...next, resume: null, resumeRecordedAt: time };
}

/** 最後に再生は新しいほうを残す */
export function applyLastPlayed(state: PlayRecordState, at: string): PlayRecordState {
  return { ...state, lastPlayedAt: latest(normalize(at), state.lastPlayedAt) };
}

let last = 0;

/** 再生の記録に付ける出来事の時刻。呼ぶたびに必ず進む */
export function nextRecordedAt(): string {
  last = Math.max(Date.now(), last + 1);
  return new Date(last).toISOString();
}

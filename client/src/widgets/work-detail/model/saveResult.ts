/**
 * 保存の結果。busy は別の保存中で受け付けなかった、blocked は正本が読めず編集を止めた。
 * failed の conflict は、基準にした値が他で変わっていた（409 や、取り消す相手が見つからない）
 */
export type SaveResult =
  | { status: "saved" }
  | { status: "busy" }
  | { status: "blocked"; message: string }
  | { status: "failed"; message: string; conflict: boolean };

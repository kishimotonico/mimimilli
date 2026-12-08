import type { LibraryQuery } from "@mimimilli/shared";

/** 欄の値を効かせた結果。通らなければ理由（欄の枠を --danger にする） */
export type ApplyResult = { ok: true } | { ok: false; message: string };

/** 欄ごとのポップオーバーの中身が受け取るもの。QUERY_FIELD_EDITORS の部品はこの形をそろえる */
export interface EditorProps<K extends keyof LibraryQuery> {
  /** 今効いている値（効かせるたびに替わる） */
  value: NonNullable<LibraryQuery[K]>;
  /** この欄で最近使った値（開いたときに読む。持たない欄は空） */
  recent: readonly NonNullable<LibraryQuery[K]>[];
  /** 欄の値を効かせる。null で欄を外す（チップは消え、ポップオーバーも閉じる）。履歴は ChipEditor が1つにまとめる */
  apply: (next: LibraryQuery[K]) => ApplyResult;
  /** 閉じるときに、打ちかけの下書きを効かせる関数を登録する（解除は null）。通らない下書きは捨てる */
  onFlush: (flush: (() => void) | null) => void;
  /** ポップオーバーを閉じる */
  close: () => void;
}

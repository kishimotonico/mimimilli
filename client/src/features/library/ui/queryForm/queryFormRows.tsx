import type { ComponentType } from "react";
import type { QueryField } from "@mimimilli/shared";
import {
  AddedFormRow,
  BookmarkedFormRow,
  DurationFormRow,
  ErrorFormRow,
  ExtraFormRow,
  KeywordFormRow,
  LastPlayedFormRow,
} from "./fieldRows";
import type { FormRowProps } from "./types";

export type FormRowField = Exclude<QueryField, "tags">;

/**
 * 条件のフォームの行の中身。欄を QueryField で網羅する別の表（React の部品を持つため、QUERY_FIELD_UI とは分ける）。
 * タグの行は、バーと同じチップと「＋タグ」（プレフィックスや候補の母集団が要る）なので QueryForm が持つ。
 */
export const QUERY_FORM_ROWS: { [K in FormRowField]: ComponentType<FormRowProps<K>> } = {
  keyword: KeywordFormRow,
  added: AddedFormRow,
  lastPlayed: LastPlayedFormRow,
  duration: DurationFormRow,
  bookmarked: BookmarkedFormRow,
  error: ErrorFormRow,
  extra: ExtraFormRow,
};

/** 行の見出し（種類の名前の文字だけ。コロンなし）。条件式は「そのほか」 */
export const FORM_ROW_LABELS: Record<FormRowField | "tags", string> = {
  keyword: "キーワード",
  tags: "タグ",
  added: "追加日",
  lastPlayed: "最終再生",
  duration: "長さ",
  bookmarked: "お気に入り",
  error: "エラー",
  extra: "そのほか",
};

import { useCallback, useEffect, useRef, useState } from "react";
import { formatKeyword, parseKeyword } from "@mimimilli/shared";
import type { LibraryViewState } from "./libraryViewState";
import { useLibraryActions, useLibraryViewSelect } from "./libraryNavigationHooks";

/** 打鍵から route へ書くまでの間隔。1文字ごとの全件検索を間引く */
const KEYWORD_DEBOUNCE_MS = 250;

interface KeywordScope {
  /** route のキーワードを打った文字列にしたもの */
  text: string;
  /** 開いているスマートフォルダー。移ったら、まだ書いていない下書きは行き先に書かない */
  folderId: string | null;
}

function selectKeyword(state: LibraryViewState): KeywordScope {
  return state.foldersStatus === "ready"
    ? { text: formatKeyword(state.view.query.keyword ?? []), folderId: state.view.folder.id }
    : { text: "", folderId: null };
}

const sameKeyword = (a: KeywordScope, b: KeywordScope) =>
  a.text === b.text && a.folderId === b.folderId;

export interface KeywordInput {
  /** 欄に出す文字列。打っている間は下書き、それ以外は route のキーワード */
  value: string;
  /** 組めない語の並びの理由（一覧のエラーと同じ文）。組めるか、空にしたら null */
  error: string | null;
  onChange: (text: string) => void;
  onCompositionStart: () => void;
  /** 変換が確定したら、間引かずにすぐ route へ書く */
  onCompositionEnd: (text: string) => void;
  /** 下書きを捨てて、すぐ空にする */
  clear: () => void;
}

/**
 * トップバーの検索欄。route に書くのは正規形にできたキーワードだけなので、打っている途中の文字列は欄の中の下書きに持つ。
 * 下書きは、IME の変換中は route へ書かず、それ以外は間引いて（空にするときは即時）書く。route のキーワードが
 * 自分の書いた値と違うものに変わったら（遷移・戻る・進む）、下書きを捨てて route の値を出す
 */
export function useKeywordInput(): KeywordInput {
  const { setKeyword } = useLibraryActions();
  const { text: current, folderId } = useLibraryViewSelect(selectKeyword, sameKeyword);
  const [draft, setDraft] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const written = useRef<string | null>(null);

  const commit = useCallback(
    (text: string) => {
      const terms = parseKeyword(text);
      const result = setKeyword(terms);
      if (result.ok) {
        written.current = formatKeyword(terms);
        setError(null);
      } else {
        setError(result.message);
      }
    },
    [setKeyword],
  );

  useEffect(() => {
    if (draft === null || composing) return;
    if (parseKeyword(draft).length === 0) {
      commit(draft);
      return;
    }
    const timer = setTimeout(() => commit(draft), KEYWORD_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, composing, commit]);

  const folderRef = useRef(folderId);
  useEffect(() => {
    const moved = folderRef.current !== folderId;
    folderRef.current = folderId;
    if (moved || current !== written.current) {
      setDraft(null);
      setError(null);
      written.current = null;
    }
  }, [current, folderId]);

  return {
    value: draft ?? current,
    error,
    onChange: (text) => setDraft(text),
    onCompositionStart: () => setComposing(true),
    onCompositionEnd: (text) => {
      setComposing(false);
      setDraft(text);
      commit(text);
    },
    clear: () => {
      setDraft("");
      commit("");
    },
  };
}

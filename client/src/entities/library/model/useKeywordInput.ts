import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { atom, useStore, type Atom } from "jotai";
import { formatKeyword, parseKeyword } from "@mimimilli/shared";
import type { LibraryViewState } from "./libraryViewState";
import { historyApplyCountAtom } from "../../navigation/model/appRouteStore";
import { useLibraryActions, useLibraryViewStateAtom } from "./libraryNavigationHooks";
import { libraryFolderIdAtom } from "./navigationAtoms";

/** 打鍵から route へ書くまでの間隔。1文字ごとの全件検索を間引く */
const KEYWORD_DEBOUNCE_MS = 250;

/** route のキーワードを、打った文字列にしたもの */
const keywordTextOf = (state: LibraryViewState): string =>
  state.foldersStatus === "ready" ? formatKeyword(state.view.query.keyword ?? []) : "";

/**
 * 描画の遷移（transition）に遅れない値。入力欄の表示と、下書きがどのスマートフォルダーのものかの判定は、
 * 移った直後の入力が遅れた描画の値と食い違わないよう、store の今の値を読む
 */
// この hook の判定（表示・下書きの帰属・履歴の適用）は、すべて store の今の値で行う。描画の値を混ぜない
function useUrgent<T>(atom: Atom<T>): T {
  const store = useStore();
  const subscribe = useCallback((onChange: () => void) => store.sub(atom, onChange), [store, atom]);
  return useSyncExternalStore(subscribe, () => store.get(atom));
}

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
 * 下書きは、IME の変換中は route へ書かず、それ以外は間引いて（空にするときは即時）書く。
 *
 * 下書きは、打った時点で route が指していたスマートフォルダー（store の値。描画はまだ追いついていないことがある）に
 * 属する。行き先が変わっても、移ったあとに打った下書きは移った先に書き、移る前に打った下書きは捨てる。
 * route のキーワードが、自分の書いた値以外に変わったら、また履歴からの適用（戻る・進む・再読み込み）があったら、
 * 下書きを捨てて route の値を出す
 */
export function useKeywordInput(): KeywordInput {
  const store = useStore();
  const { setKeyword } = useLibraryActions();
  const stateAtom = useLibraryViewStateAtom();
  const textAtom = useMemo(() => atom((get) => keywordTextOf(get(stateAtom))), [stateAtom]);
  const current = useUrgent(textAtom);
  const folderId = useUrgent(libraryFolderIdAtom);
  const historyApplies = useUrgent(historyApplyCountAtom);
  const [draft, setDraft] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 自分が route へ書いた、正規化したあとのキーワード */
  const written = useRef<string | null>(null);
  /** 最後に route へ書こうとした下書き（同じ文字列を二重に書かない） */
  const committed = useRef<string | null>(null);
  /** 下書きを打った時点の、route のスマートフォルダー */
  const draftFolder = useRef<string | null>(null);

  const startDraft = useCallback(
    (text: string) => {
      draftFolder.current = store.get(libraryFolderIdAtom);
      setDraft(text);
    },
    [store],
  );

  const discard = useCallback(() => {
    setDraft(null);
    setError(null);
    written.current = null;
    committed.current = null;
    draftFolder.current = null;
  }, []);

  const commit = useCallback(
    (text: string) => {
      if (draftFolder.current !== store.get(libraryFolderIdAtom)) {
        discard();
        return;
      }
      committed.current = text;
      const result = setKeyword(parseKeyword(text));
      if (result.ok) {
        written.current = formatKeyword(result.keyword ?? []);
        setError(null);
      } else {
        setError(result.message);
      }
    },
    [store, setKeyword, discard],
  );

  useEffect(() => {
    if (draft === null || composing || committed.current === draft) return;
    if (parseKeyword(draft).length === 0) {
      commit(draft);
      return;
    }
    const timer = setTimeout(() => commit(draft), KEYWORD_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, composing, commit]);

  const lastApplies = useRef(historyApplies);
  useEffect(() => {
    if (lastApplies.current === historyApplies) return;
    lastApplies.current = historyApplies;
    discard();
  }, [historyApplies, discard]);

  const lastFolder = useRef(folderId);
  const lastCurrent = useRef(current);
  useEffect(() => {
    const moved = lastFolder.current !== folderId;
    const changedOutside = current !== lastCurrent.current && current !== written.current;
    lastFolder.current = folderId;
    lastCurrent.current = current;
    const belongsHere = draftFolder.current === folderId;
    if (moved ? !belongsHere : changedOutside) discard();
  }, [current, folderId, discard]);

  return {
    value: draft ?? current,
    error,
    onChange: startDraft,
    onCompositionStart: () => setComposing(true),
    onCompositionEnd: (text) => {
      setComposing(false);
      startDraft(text);
      commit(text);
    },
    clear: () => {
      startDraft("");
      commit("");
    },
  };
}

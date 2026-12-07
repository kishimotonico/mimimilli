import type { LibraryQuery } from "@mimimilli/shared";
import type { EditorProps } from "./types";

/** お気に入り・エラー: 「あり／なし」の2つのボタン。押したときに効かせて閉じる */
export default function FlagEditor<K extends "bookmarked" | "error">({
  value,
  apply,
  close,
}: EditorProps<K>) {
  const choose = (next: boolean) => {
    if (apply(next as LibraryQuery[K]).ok) close();
  };
  return (
    <div className="mll-ce">
      <div className="mll-ce__flags">
        <button
          type="button"
          className="mll-ce__flag"
          aria-pressed={value}
          onClick={() => choose(true)}
        >
          あり
        </button>
        <button
          type="button"
          className="mll-ce__flag"
          aria-pressed={!value}
          onClick={() => choose(false)}
        >
          なし
        </button>
      </div>
    </div>
  );
}

import { useState } from "react";
import { formatKeyword, parseKeyword } from "@mimimilli/shared";
import { onEnterCommit } from "./keys";
import type { EditorProps } from "./types";
import { useFlush } from "./useFlush";

/** キーワード: 語の入力（空白区切りで AND、- の付いた語は除外。引用符で句）。Enter・フォーカスが外れたとき・閉じたときに効かせる */
export default function KeywordEditor({ value, apply, onFlush, close }: EditorProps<"keyword">) {
  const [text, setText] = useState(() => formatKeyword(value));
  const [invalid, setInvalid] = useState(false);

  /** 効かせたら true。空は効かせない（外すのは ×）。通らない語（11語目・含むと除外の衝突）は枠を --danger にする */
  const commit = (): boolean => {
    const terms = parseKeyword(text);
    if (terms.length === 0) {
      setInvalid(false);
      return false;
    }
    const result = apply(terms);
    setInvalid(!result.ok);
    return result.ok;
  };
  useFlush(onFlush, () => {
    commit();
  });

  return (
    <div className="mll-ce">
      <input
        type="text"
        autoComplete="off"
        className="mll-ce__input is-wide"
        aria-label="キーワード"
        aria-invalid={invalid || undefined}
        placeholder="語を入れる"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setInvalid(false);
        }}
        onKeyDown={onEnterCommit(() => {
          if (commit()) close();
        })}
        onBlur={() => commit()}
      />
    </div>
  );
}

import { useState } from "react";
import { durationRangeValue } from "../../conditionSentence";
import { parseIntegerInput } from "../../numberInput";
import { isDurationDraftValid } from "./durationDraft";
import { onEnterCommit } from "./keys";
import type { EditorProps } from "./types";
import { useFlush } from "./useFlush";

/** 長さ: `[下限] 〜 [上限] 分`。片方だけなら以上・以下。Enter・フォーカスが外れたとき・閉じたときに効かせる */
export default function DurationEditor({
  value,
  recent,
  apply,
  onFlush,
  close,
}: EditorProps<"duration">) {
  const [min, setMin] = useState(value.minMin === null ? "" : String(value.minMin));
  const [max, setMax] = useState(value.maxMin === null ? "" : String(value.maxMin));
  const [rejected, setRejected] = useState(false);
  // 打っている途中でも、下書きが通らなければ枠を --danger にする（効かせはしない）。範囲の規則は shared の正規化に任せる
  const invalid = rejected || !isDurationDraftValid(min, max);
  const setInvalid = setRejected;

  /** 効かせたら true。両方空は効かせない（外すのは ×）。通らない値は枠を --danger にする */
  const commit = (nextMin = min, nextMax = max): boolean => {
    const minMin = parseIntegerInput(nextMin);
    const maxMin = parseIntegerInput(nextMax);
    if (minMin === "invalid" || maxMin === "invalid") {
      setInvalid(true);
      return false;
    }
    if (minMin === null && maxMin === null) {
      setInvalid(false);
      return false;
    }
    const result = apply({ minMin, maxMin });
    setInvalid(!result.ok);
    return result.ok;
  };
  useFlush(onFlush, () => {
    commit();
  });

  const input = (label: string, text: string, set: (text: string) => void) => (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      className="mll-ce__input is-num"
      aria-label={label}
      aria-invalid={invalid || undefined}
      placeholder={label}
      value={text}
      onChange={(event) => {
        set(event.target.value);
        setInvalid(false);
      }}
      onKeyDown={onEnterCommit(() => {
        if (commit()) close();
      })}
      onBlur={() => commit()}
    />
  );

  return (
    <div className="mll-ce">
      <div className="mll-ce__row">
        {input("下限", min, setMin)}
        <span className="mll-ce__unit">〜</span>
        {input("上限", max, setMax)}
        <span className="mll-ce__unit">分</span>
      </div>
      {recent.length > 0 && (
        <div className="mll-ce__recent">
          最近
          {recent.map((item) => (
            <button
              key={`${item.minMin}-${item.maxMin}`}
              type="button"
              className="mll-ce__recent-item"
              onClick={() => {
                setMin(item.minMin === null ? "" : String(item.minMin));
                setMax(item.maxMin === null ? "" : String(item.maxMin));
                setInvalid(!apply(item).ok);
              }}
            >
              {durationRangeValue(item.minMin, item.maxMin)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

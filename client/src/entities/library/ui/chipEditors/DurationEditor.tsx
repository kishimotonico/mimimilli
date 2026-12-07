import { useState } from "react";
import { EMPTY_QUERY, tryNormalizeQuery } from "@mimimilli/shared";
import { durationRangeValue } from "../../conditionSentence";
import { parseIntegerInput } from "../../numberInput";
import { onEnterCommit } from "./keys";
import type { EditorProps } from "./types";
import { useFlush } from "./useFlush";

/** 両方空は通らないのではなく「まだ何も入れていない」ので赤くしない。読めない整数・shared の欄の検証（範囲・下限 ≤ 上限）に通らない下書きは通らない */
function isDraftValid(min: string, max: string): boolean {
  const minMin = parseIntegerInput(min);
  const maxMin = parseIntegerInput(max);
  if (minMin === "invalid" || maxMin === "invalid") return false;
  if (minMin === null && maxMin === null) return true;
  return tryNormalizeQuery({ ...EMPTY_QUERY, duration: { minMin, maxMin } }).ok;
}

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
  const invalid = rejected || !isDraftValid(min, max);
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

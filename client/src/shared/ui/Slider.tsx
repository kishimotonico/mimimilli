import type { KeyboardEvent, PointerEvent, Ref } from "react";
import { Slider as ArkSlider } from "@ark-ui/react/slider";
import { cn } from "../lib/cn";
import { isPrimaryPointerButton } from "../lib/pointerButton";

interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Shift+矢印・PageUp/PageDown の幅。現在値から動かし、倍数への丸めはしない */
  largeStep?: number;
  label: string;
  disabled?: boolean;
  onValueChange: (value: number) => void;
  /** 幅など配置だけを渡す。見た目は `.mle-slider` が持つ */
  className?: string;
  thumbRef?: Ref<HTMLDivElement>;
}

const KEY_DIRECTION: Record<string, 1 | -1> = {
  PageUp: 1,
  PageDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
};

export default function Slider({
  value,
  min,
  max,
  step = 1,
  largeStep = step * 10,
  label,
  disabled,
  onValueChange,
  className,
  thumbRef,
}: SliderProps) {
  // zag は横向きの ↑↓ を捨て、Shift/Page は largeStep の倍数へ丸めるので、この2系統は自前で動かす
  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const direction = KEY_DIRECTION[e.key];
    if (!direction || disabled) return;
    const isLarge = e.key.startsWith("Page") || e.shiftKey;
    const isVerticalArrow = e.key === "ArrowUp" || e.key === "ArrowDown";
    if (!isLarge && !isVerticalArrow) return;
    e.preventDefault();
    e.stopPropagation();
    const delta = isLarge ? largeStep : step;
    onValueChange(Math.min(max, Math.max(min, value + direction * delta)));
  };

  // zag は document で move/up を見るだけで、サムの pointerdown は伝播も止める。外で離した click が祖先へ届かないよう、capture 段で Root に捕捉させる
  const captureDrag = (e: PointerEvent<HTMLElement>) => {
    if (disabled || !isPrimaryPointerButton(e)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  return (
    <ArkSlider.Root
      className={cn("mle-slider", className)}
      value={[value]}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      thumbAlignment="center"
      aria-label={[label]}
      onPointerDownCapture={captureDrag}
      onValueChange={({ value: next }) => onValueChange(next[0] ?? value)}
    >
      <ArkSlider.Control className="mle-slider__control">
        <ArkSlider.Track className="mle-slider__track">
          <ArkSlider.Range className="mle-slider__range" />
        </ArkSlider.Track>
        <ArkSlider.Thumb
          index={0}
          className="mle-slider__thumb"
          ref={thumbRef}
          onKeyDown={handleKeyDown}
        />
      </ArkSlider.Control>
    </ArkSlider.Root>
  );
}

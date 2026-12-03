import type { KeyboardEvent, Ref } from "react";
import { Slider as ArkSlider } from "@ark-ui/react/slider";
import { cn } from "../lib/cn";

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

const LARGE_STEP_DIRECTION: Record<string, 1 | -1> = {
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
  const handleLargeStep = (e: KeyboardEvent<HTMLElement>) => {
    const direction = LARGE_STEP_DIRECTION[e.key];
    const isLarge = e.key.startsWith("Page") || e.shiftKey;
    if (!direction || !isLarge || disabled) return;
    e.preventDefault();
    e.stopPropagation();
    onValueChange(Math.min(max, Math.max(min, value + direction * largeStep)));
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
          onKeyDown={handleLargeStep}
        />
      </ArkSlider.Control>
    </ArkSlider.Root>
  );
}

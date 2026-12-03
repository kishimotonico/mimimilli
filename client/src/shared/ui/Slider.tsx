import type { Ref } from "react";
import { Slider as ArkSlider } from "@ark-ui/react/slider";
import { cn } from "../lib/cn";

interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  label: string;
  disabled?: boolean;
  onValueChange: (value: number) => void;
  /** 幅など配置だけを渡す。見た目は `.mle-slider` が持つ */
  className?: string;
  thumbRef?: Ref<HTMLDivElement>;
}

export default function Slider({
  value,
  min,
  max,
  step = 1,
  label,
  disabled,
  onValueChange,
  className,
  thumbRef,
}: SliderProps) {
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
        <ArkSlider.Thumb index={0} className="mle-slider__thumb" ref={thumbRef} />
      </ArkSlider.Control>
    </ArkSlider.Root>
  );
}

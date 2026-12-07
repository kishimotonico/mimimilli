import { ToggleGroup as ArkToggleGroup } from "@ark-ui/react/toggle-group";
import { cn } from "../lib/cn";

export interface ToggleOption {
  value: string;
  label: string;
}

interface ToggleGroupProps {
  options: readonly ToggleOption[];
  /** 選ばれている値。何も選ばれていなければ null */
  value: string | null;
  /** 選んだ値。選ばれているボタンをもう一度押すと null（何も選ばない状態に戻せる） */
  onChange: (value: string | null) => void;
  disabled?: boolean;
  invalid?: boolean;
  "aria-label": string;
  className?: string;
}

/** ボタンをつないだ選択。何も選ばれていない状態を持てる（選んだものをもう一度押すと外れる）。Ark の ToggleGroup */
export default function ToggleGroup({
  options,
  value,
  onChange,
  disabled = false,
  invalid = false,
  "aria-label": ariaLabel,
  className,
}: ToggleGroupProps) {
  return (
    <ArkToggleGroup.Root
      multiple={false}
      deselectable
      disabled={disabled}
      value={value === null ? [] : [value]}
      onValueChange={({ value: next }) => onChange(next[0] ?? null)}
      aria-label={ariaLabel}
      data-invalid={invalid || undefined}
      className={cn("mll-toggle", className)}
    >
      {options.map((option) => (
        <ArkToggleGroup.Item key={option.value} value={option.value} className="mll-toggle__item">
          {option.label}
        </ArkToggleGroup.Item>
      ))}
    </ArkToggleGroup.Root>
  );
}

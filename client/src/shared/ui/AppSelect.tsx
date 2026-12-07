import { useMemo, useRef, type Ref } from "react";
import { createListCollection, Select, useSelect } from "@ark-ui/react/select";
import { Portal } from "@ark-ui/react/portal";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { cn } from "../lib/cn";
import { I } from "./Icon";
import { ignoreComposingKey } from "./layer/keys";
import { layerContainer } from "./layer/layerDom";
import { layerPositioning } from "./layer/layerPositioning";
import { layerPanelClass } from "./layer/layerStyles";
import { useCloseOnAnchorScroll } from "./layer/useCloseOnAnchorScroll";
import { usePresenceLifetime } from "./layer/usePresenceLifetime";
import { menuItemClass, MENU_CHECK_COLUMN_CLASS } from "./menu/menuStyles";
import { useMotionVariants } from "./useMotionVariants";

export interface AppSelectOption {
  /** 空文字も値として使える */
  value: string;
  label: string;
}

interface AppSelectProps {
  label: string;
  /** ラベルを見えなくする（読み上げには出す）。入力の行の中に置くとき */
  hideLabel?: boolean;
  value: string;
  options: AppSelectOption[];
  /** 値が options に無いときの表示 */
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  /** field: ダイアログのフィールド（高さ 26px、幅いっぱい）。inline: 行の中の入力（高さ 28px、内容の幅） */
  size?: "field" | "inline";
  triggerRef?: Ref<HTMLButtonElement>;
  /** トリガーの見た目を呼び出し側の class に任せる（size の枠・地・高さを付けない）。行の中の入力とそろえるとき */
  triggerClassName?: string;
  /** トリガーに付ける data 属性（呼び出し側が印として使う） */
  triggerData?: Record<`data-${string}`, string | boolean>;
  onChange: (value: string) => void;
}

/** zag の select は空文字を値として選べない（閉じたトリガーの ←／Home が捨てる）ので、部品の中だけ番兵に写す */
const EMPTY_VALUE = "__empty__";
const toInner = (value: string) => (value === "" ? EMPTY_VALUE : value);
const fromInner = (value: string) => (value === EMPTY_VALUE ? "" : value);

const TRIGGER_CLASS = {
  field:
    "flex h-[26px] w-full min-w-0 items-center gap-1.5 rounded-[5px] border border-line bg-paper-1 px-1.5 text-left text-ink-0 disabled:cursor-not-allowed disabled:bg-paper-2 disabled:text-ink-2",
  inline:
    "flex h-7 min-w-[64px] items-center gap-1.5 rounded-[6px] border border-line bg-paper-1 px-2 text-left font-jp text-body text-ink-0 disabled:cursor-not-allowed disabled:bg-paper-2 disabled:text-ink-2",
} as const;

/**
 * Ark の Select を、アプリの層（portal・フォーカス・IME）に合わせたもの。開いたリストは、所属するポップオーバーの内側へ
 * portal するので、ポップオーバーの中で選んでも親は閉じない。`.mll-fld` の直下（size: field）にも、行の中（size: inline）にも置ける。
 */
export default function AppSelect({
  label,
  hideLabel = false,
  value,
  options,
  placeholder,
  disabled = false,
  invalid = false,
  size = "field",
  triggerRef,
  triggerClassName,
  triggerData,
  onChange,
}: AppSelectProps) {
  const items = useMemo(
    () => options.map((option) => ({ ...option, value: toInner(option.value) })),
    [options],
  );
  const collection = useMemo(() => createListCollection({ items }), [items]);
  const select = useSelect({
    collection,
    value: [toInner(value)],
    disabled,
    positioning: layerPositioning({
      sameWidth: size === "field",
      placement: "bottom-start",
    }),
    onValueChange: (details) => onChange(fromInner(details.value[0] ?? EMPTY_VALUE)),
  });
  const { open } = select;
  const { present, onExitComplete } = usePresenceLifetime(open);
  const controlRef = useRef<HTMLDivElement>(null);
  useCloseOnAnchorScroll(
    open,
    () => controlRef.current,
    () => select.setOpen(false),
  );

  return (
    <Select.RootProvider
      value={select}
      present={present}
      className={size === "field" ? "contents" : "inline-flex"}
    >
      <Select.Label className={hideLabel ? "sr-only" : undefined}>{label}</Select.Label>
      <Select.Control ref={controlRef} className="min-w-0">
        <Select.Trigger
          ref={triggerRef}
          aria-invalid={invalid || undefined}
          {...triggerData}
          className={
            triggerClassName
              ? cn("flex items-center gap-1.5 text-left", triggerClassName)
              : cn(TRIGGER_CLASS[size], invalid && "border-danger")
          }
        >
          <Select.ValueText placeholder={placeholder} className="min-w-0 flex-1 truncate" />
          <I.chevD size={12} className="shrink-0 text-ink-2" />
        </Select.Trigger>
      </Select.Control>
      <AnimatePresence onExitComplete={onExitComplete}>
        {open && (
          <Popup key="popup" options={items} container={layerContainer(controlRef.current)} />
        )}
      </AnimatePresence>
    </Select.RootProvider>
  );
}

function Popup({
  options,
  container,
}: {
  options: AppSelectOption[];
  container: HTMLElement | null;
}) {
  const isPresent = useIsPresent();
  const { layerScale } = useMotionVariants();
  const containerRef = useRef(container);
  return (
    <Portal container={containerRef}>
      <Select.Positioner>
        <Select.Content asChild>
          <motion.div
            {...layerScale()}
            onKeyDownCapture={ignoreComposingKey}
            inert={!isPresent}
            className={`${layerPanelClass} max-h-[min(320px,var(--available-height))] overflow-y-auto p-1 outline-none`}
          >
            {options.map((option) => (
              <Select.Item key={option.value} item={option} className={menuItemClass()}>
                <span aria-hidden="true" className={MENU_CHECK_COLUMN_CLASS}>
                  <Select.ItemIndicator>
                    <I.check size={12} />
                  </Select.ItemIndicator>
                </span>
                <Select.ItemText className="min-w-0 flex-1 truncate">
                  {option.label}
                </Select.ItemText>
              </Select.Item>
            ))}
          </motion.div>
        </Select.Content>
      </Select.Positioner>
    </Portal>
  );
}

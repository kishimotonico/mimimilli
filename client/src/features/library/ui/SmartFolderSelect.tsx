import { useMemo, useRef, type Ref } from "react";
import { createListCollection, Select, useSelect } from "@ark-ui/react/select";
import { Portal } from "@ark-ui/react/portal";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { I } from "../../../shared/ui/Icon";
import { ignoreComposingKey } from "../../../shared/ui/layer/keys";
import { layerContainer } from "../../../shared/ui/layer/layerDom";
import { layerPositioning } from "../../../shared/ui/layer/layerPositioning";
import { layerPanelClass } from "../../../shared/ui/layer/layerStyles";
import { useCloseOnAnchorScroll } from "../../../shared/ui/layer/useCloseOnAnchorScroll";
import { usePresenceLifetime } from "../../../shared/ui/layer/usePresenceLifetime";
import { menuItemClass, MENU_CHECK_COLUMN_CLASS } from "../../../shared/ui/menu/menuStyles";
import { useMotionVariants } from "../../../shared/ui/useMotionVariants";

export interface SmartFolderSelectOption {
  /** 空文字も値として使える */
  value: string;
  label: string;
}

interface SmartFolderSelectProps {
  label: string;
  value: string;
  options: SmartFolderSelectOption[];
  disabled?: boolean;
  triggerRef?: Ref<HTMLButtonElement>;
  onChange: (value: string) => void;
}

/** 検索の保存ダイアログのフィールド。`.mll-fld` の直下に置き、ラベルと入力を並べる */
export default function SmartFolderSelect({
  label,
  value,
  options,
  disabled = false,
  triggerRef,
  onChange,
}: SmartFolderSelectProps) {
  const collection = useMemo(() => createListCollection({ items: options }), [options]);
  const select = useSelect({
    collection,
    value: [value],
    disabled,
    positioning: layerPositioning({
      sameWidth: true,
      placement: "bottom-start",
    }),
    onValueChange: (details) => onChange(details.value[0] ?? ""),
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
    <Select.RootProvider value={select} present={present} className="contents">
      <Select.Label>{label}</Select.Label>
      <Select.Control ref={controlRef}>
        <Select.Trigger
          ref={triggerRef}
          className="flex h-[26px] w-full min-w-0 items-center gap-1.5 rounded-[5px] [font:inherit] border border-line bg-paper-1 px-1.5 text-left font-jp text-ink-0 disabled:cursor-not-allowed disabled:bg-paper-2 disabled:text-ink-2"
        >
          <Select.ValueText className="min-w-0 flex-1 truncate" />
          <I.chevD size={12} className="shrink-0 text-ink-2" />
        </Select.Trigger>
      </Select.Control>
      <AnimatePresence onExitComplete={onExitComplete}>
        {open && (
          <Popup key="popup" options={options} container={layerContainer(controlRef.current)} />
        )}
      </AnimatePresence>
    </Select.RootProvider>
  );
}

function Popup({
  options,
  container,
}: {
  options: SmartFolderSelectOption[];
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

import { useRef, useState, type Ref } from "react";
import { normalizeTag } from "@mimimilli/shared";
import { I } from "../../../../shared/ui/Icon";
import IconButton from "../../../../shared/ui/IconButton";
import TagCombobox from "../../../../shared/ui/TagCombobox";
import {
  MotionPopoverRoot,
  MotionPopoverTrigger,
  PopoverPopup,
  useMotionPopover,
} from "../../../../shared/ui/popover/MotionPopover";

interface TagAddPopoverProps {
  suggestions: string[];
  excludeTags: string[];
  /** 無効。フォーカスを残したまま開けなくし、開いていれば閉じる */
  disabled?: boolean;
  triggerRef?: Ref<HTMLButtonElement>;
  onSelect: (tag: string) => void;
}

/** タグ列の末尾の ＋ と、タグ入力のポップオーバー。Esc は候補、ポップオーバーの順に1段ずつ閉じる */
export function TagAddPopover({
  suggestions,
  excludeTags,
  disabled = false,
  triggerRef,
  onSelect,
}: TagAddPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const popupRef = useRef<HTMLDivElement>(null);

  if (disabled && isOpen) setIsOpen(false);

  const popover = useMotionPopover({
    open: isOpen,
    onOpenChange: ({ open }) => setIsOpen(open),
    disabled,
    positioning: { placement: "bottom-start" },
    initialFocusEl: () => popupRef.current?.querySelector("input") ?? null,
  });

  return (
    <MotionPopoverRoot handle={popover}>
      <MotionPopoverTrigger>
        <IconButton
          ref={triggerRef}
          icon={I.add}
          label="タグを追加"
          size="xs"
          tone="muted"
          className="bg-paper-2 hover:bg-paper-3"
          aria-expanded={isOpen}
        />
      </MotionPopoverTrigger>
      <PopoverPopup ref={popupRef} aria-label="タグを追加" className="w-[260px]">
        <TagCombobox
          width="full"
          suggestions={suggestions}
          excludeTags={excludeTags}
          disabled={disabled}
          canCreate={(tag) => normalizeTag(tag) !== null}
          onSelect={(tag) => {
            popover.closeAndReturn();
            onSelect(tag);
          }}
          onCancel={popover.closeAndReturn}
        />
      </PopoverPopup>
    </MotionPopoverRoot>
  );
}

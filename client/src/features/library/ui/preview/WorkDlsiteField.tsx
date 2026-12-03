import { useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import type { Work } from "@mimimilli/shared";
import { DLSITE_LINKAGE_STATUS_LABEL } from "../../../../entities/work/workStatusLabel";
import { cn } from "../../../../shared/lib/cn";
import Button from "../../../../shared/ui/Button";
import { I } from "../../../../shared/ui/Icon";
import TextInput from "../../../../shared/ui/TextInput";
import { isComposingKey } from "../../../../shared/ui/layer/keys";
import {
  MotionPopoverRoot,
  MotionPopoverTrigger,
  PopoverPopup,
  useMotionPopover,
} from "../../../../shared/ui/popover/MotionPopover";
import { DlsiteApplyDialog } from "./DlsiteApplyDialog";
import { useDlsiteLink, type DlsiteLinkEditor } from "./useDlsiteLink";
import { formatDlsiteSummary } from "./workInfoFormat";

interface WorkDlsiteFieldProps {
  work: Work;
  editor: DlsiteLinkEditor;
}

/** 情報欄の DLsite 行。押すと連携のポップオーバーが開き、取得結果の確認ダイアログへ進める */
export function WorkDlsiteField({ work, editor }: WorkDlsiteFieldProps) {
  const link = useDlsiteLink(work, editor);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const summary = formatDlsiteSummary(work.dlsite);
  const status = editor.snapshot?.dlsite.status ?? work.dlsite.status;
  const isSkipped = status === "skipped";
  const unavailable = editor.isSaving || !editor.canEditSource;
  const canConfirm = !unavailable && link.rjCode.trim() !== "" && !isSkipped;
  const error = link.error ?? editor.blockedMessage;

  const popover = useMotionPopover({
    open,
    onOpenChange: ({ open: next }) => {
      if (next) link.resetForm();
      setOpen(next);
    },
    positioning: { placement: "bottom-start" },
    initialFocusEl: () => inputRef.current,
  });

  const confirm = async () => {
    if (await link.fetchInfo()) setOpen(false);
  };

  return (
    <>
      <div className="mle-prv__fld">
        <div className="mle-prv__fld-label">DLsite</div>
        <div className="mle-prv__fld-value">
          <MotionPopoverRoot handle={popover}>
            <MotionPopoverTrigger>
              <button
                ref={triggerRef}
                type="button"
                aria-label="DLsite連携を開く"
                aria-expanded={open}
                className={cn(
                  "group -mx-1.5 flex min-h-[26px] w-[calc(100%+12px)] cursor-pointer items-center justify-between gap-2 rounded-1 px-1.5 text-left hover:bg-paper-2",
                  open && "bg-paper-2",
                )}
              >
                <span className={cn(summary.isValue ? "mle-prv__fld-mono" : "mle-prv__fld-none")}>
                  {summary.text}
                </span>
                <I.edit size={11} className="text-ink-3 opacity-0 group-hover:opacity-100" />
              </button>
            </MotionPopoverTrigger>
            <PopoverPopup aria-label="DLsite連携" className="w-[300px]">
              <div className="mb-2 flex items-center gap-2 font-sans text-label font-semibold text-ink-1">
                <span>DLsite連携</span>
                <span
                  className={cn(
                    "rounded-pill px-2 py-px text-label font-medium",
                    status === "applied"
                      ? "bg-[color-mix(in_oklch,var(--r-leaf)_12%,transparent)] text-[var(--r-leaf)]"
                      : "bg-paper-3 text-ink-2",
                  )}
                >
                  {DLSITE_LINKAGE_STATUS_LABEL[status]}
                </span>
              </div>
              <TextInput
                ref={inputRef}
                aria-label="DLsite RJ/VJコード"
                font="mono"
                className="h-[26px]"
                value={link.rjCode}
                readOnly={editor.isSaving}
                placeholder="RJ123456 / VJ123456"
                onChange={(event) => link.setRjCode(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || isComposingKey(event)) return;
                  event.preventDefault();
                  if (canConfirm) void confirm();
                }}
              />
              <div className="mt-2 flex gap-1.5">
                <Button
                  className="flex-1"
                  softDisabled={unavailable}
                  onClick={() => void link.saveCode()}
                >
                  コードを保存
                </Button>
                <Button
                  className="flex-1"
                  variant="primary"
                  softDisabled={!canConfirm}
                  onClick={() => void confirm()}
                >
                  取得結果を確認
                </Button>
              </div>
              <label className="mt-2.5 flex cursor-pointer items-center gap-1.5 font-jp text-secondary text-ink-1">
                <input
                  type="checkbox"
                  className="accent-acc"
                  checked={isSkipped}
                  disabled={!editor.canEditSource}
                  aria-disabled={editor.isSaving}
                  onChange={() => {
                    if (!unavailable) void link.toggleSkipped();
                  }}
                />
                この作品は連携しない
              </label>
              {error && (
                <p className="mt-2 text-caption text-[color:var(--r-coral)]" role="alert">
                  {error}
                </p>
              )}
            </PopoverPopup>
          </MotionPopoverRoot>
        </div>
      </div>
      <AnimatePresence>
        {link.fetched && link.selection && (
          <DlsiteApplyDialog
            work={work}
            rjCode={link.fetched.rjCode}
            diff={link.fetched.diff}
            dlsiteCover={link.fetched.preview.cachedCover}
            hasCover={link.fetched.hasCover}
            busy={editor.isSaving}
            stale={link.fetched.stale}
            error={link.fetched.applyError}
            selection={link.selection}
            fallbackFocus={() => triggerRef.current}
            onSelectionChange={link.setSelection}
            onApply={() => void link.apply()}
            onRefetch={() => void link.refetchInfo()}
            onClose={link.closeDialog}
          />
        )}
      </AnimatePresence>
    </>
  );
}

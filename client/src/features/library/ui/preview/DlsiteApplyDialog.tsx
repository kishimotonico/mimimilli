import type { ReactNode } from "react";
import type {
  DlsiteApplySelectionInput,
  DlsiteCachedCover,
  DlsiteWorkDiff,
  Work,
} from "@mimimilli/shared";
import { getDlsiteCoverUrl } from "../../../../entities/dlsite/dlsiteCoverUrl";
import { useTagPrefixes } from "../../../../entities/tag/useTagPrefixes";
import { tagPrefixDefinition } from "../../../../entities/tag/tagPrefixDefinition";
import CoverImg from "../../../../entities/work/ui/CoverImg";
import Tag from "../../../../entities/work/ui/Tag";
import { cn } from "../../../../shared/lib/cn";
import Button from "../../../../shared/ui/Button";
import Modal, { ModalFooter, ModalHeader } from "../../../../shared/ui/dialog/Modal";
import {
  buildDlsiteDiffView,
  countDlsiteSelection,
  type DlsiteChangeRow,
  type DlsiteFixedRow,
} from "../../model/dlsiteDiffView";

interface DlsiteApplyDialogProps {
  work: Work;
  rjCode: string;
  diff: DlsiteWorkDiff;
  /** 反映後に見せるDLsiteのカバー。取得できていなければ null */
  dlsiteCover: DlsiteCachedCover | null;
  hasCover: boolean;
  busy: boolean;
  /** 取得し直さないと適用できない状態。適用の代わりに「取得し直す」を出す */
  stale: boolean;
  error: string | null;
  selection: DlsiteApplySelectionInput;
  /** 閉じたあと、開いた元（ポップオーバー）が消えているときのフォーカスの戻し先 */
  fallbackFocus: () => HTMLElement | null;
  onSelectionChange: (selection: DlsiteApplySelectionInput) => void;
  onApply: () => void;
  onRefetch: () => void;
  onClose: () => void;
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <section className="mt-3.5 first:mt-0.5">
      <h3 className="mb-0.5 flex items-center gap-2 font-sans text-label font-semibold tracking-[0.08em] text-ink-2">
        <span>{title}</span>
        <span className="font-mono tracking-normal text-ink-3">{count}</span>
        <span className="h-px flex-1 bg-line-soft" />
      </h3>
      {children}
    </section>
  );
}

const ROW_BASE =
  "grid grid-cols-[18px_56px_minmax(0,1fr)] items-start gap-x-2.5 border-b border-line-soft py-[9px] text-secondary leading-[1.5]";

function ChangeValue({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-baseline gap-2">
      <span className="w-11 flex-none font-mono text-[10px] text-ink-3">{caption}</span>
      <span className="min-w-0 break-words">{children}</span>
    </div>
  );
}

function CoverThumb({ children }: { children: ReactNode }) {
  return (
    <span className="mr-1.5 inline-block size-[22px] shrink-0 overflow-hidden rounded-[3px] align-middle">
      {children}
    </span>
  );
}

interface ChangeRowProps {
  row: DlsiteChangeRow;
  checked: boolean;
  work: Work;
  dlsiteCover: DlsiteCachedCover | null;
  onCheckedChange: (checked: boolean) => void;
}

function ChangeRow({ row, checked, work, dlsiteCover, onCheckedChange }: ChangeRowProps) {
  const isCover = row.field === "cover";
  return (
    <label className={cn(ROW_BASE, "cursor-pointer")}>
      <input
        type="checkbox"
        className="mt-[3px] accent-acc"
        aria-label={row.label}
        checked={checked}
        onChange={(event) => onCheckedChange(event.target.checked)}
      />
      <span className="font-medium text-ink-1">{row.label}</span>
      <span className="flex min-w-0 flex-col gap-[3px]">
        <ChangeValue caption="現在">
          <span className="inline-flex items-center text-ink-3">
            {isCover && work.cover && (
              <CoverThumb>
                <CoverImg id={work.id} title={work.title} cover={work.cover} size={22} radius={3} />
              </CoverThumb>
            )}
            {row.before}
          </span>
        </ChangeValue>
        <ChangeValue caption="反映後">
          <span
            className={cn(
              "inline-flex items-center",
              checked ? "font-medium text-ink-0" : "text-ink-2",
            )}
          >
            {isCover && dlsiteCover && (
              <CoverThumb>
                <img
                  src={getDlsiteCoverUrl(dlsiteCover)}
                  alt=""
                  className="size-full object-cover"
                />
              </CoverThumb>
            )}
            {row.after ?? "DLsite画像"}
          </span>
        </ChangeValue>
      </span>
    </label>
  );
}

function FixedRow({ row }: { row: DlsiteFixedRow }) {
  return (
    <div className={cn(ROW_BASE, "grid-cols-[18px_56px_minmax(0,1fr)_auto] opacity-60")}>
      <input type="checkbox" className="mt-[3px]" disabled aria-label={row.label} />
      <span className="text-ink-1">{row.label}</span>
      <span className="flex min-w-0 gap-2 break-words">
        <span>{row.value}</span>
        {row.reason && <span className="text-ink-2">{row.reason}</span>}
      </span>
      <span className="self-start rounded-pill bg-paper-3 px-1.5 py-px font-mono text-[10px] text-ink-2">
        {row.state === "same" ? "同一" : "対象外"}
      </span>
    </div>
  );
}

export function DlsiteApplyDialog({
  work,
  rjCode,
  diff,
  dlsiteCover,
  hasCover,
  busy,
  stale,
  error,
  selection,
  fallbackFocus,
  onSelectionChange,
  onApply,
  onRefetch,
  onClose,
}: DlsiteApplyDialogProps) {
  const { tagPrefixes } = useTagPrefixes();
  const view = buildDlsiteDiffView(diff, hasCover);
  const count = countDlsiteSelection(view, selection);
  const close = () => {
    if (!busy) onClose();
  };
  const toggleTag = (tag: string, checked: boolean) =>
    onSelectionChange({
      ...selection,
      tags: checked ? [...selection.tags, tag] : selection.tags.filter((item) => item !== tag),
    });
  const chip = (tag: string) => (
    <Tag tag={tag} definition={tagPrefixDefinition(tag, tagPrefixes)} />
  );

  return (
    <Modal
      onClose={close}
      canBackdropClose={() => !busy}
      fallbackFocus={fallbackFocus}
      size={680}
      labelledBy="dlsite-apply-title"
    >
      <ModalHeader
        title={
          <>
            DLsite情報の適用
            <span className="ml-2.5 font-mono text-mono font-medium text-ink-2">{rjCode}</span>
          </>
        }
        titleId="dlsite-apply-title"
        onClose={close}
        closeDisabled={busy}
      />
      <div className="mll-selectable min-h-0 flex-1 overflow-y-auto px-[18px] pb-3 text-secondary">
        {view.changes.length > 0 && (
          <Section title="変更" count={view.changes.length}>
            {view.changes.map((row) => (
              <ChangeRow
                key={row.field}
                row={row}
                checked={selection[row.field]}
                work={work}
                dlsiteCover={dlsiteCover}
                onCheckedChange={(checked) =>
                  onSelectionChange({ ...selection, [row.field]: checked })
                }
              />
            ))}
          </Section>
        )}
        {diff.tags.length > 0 && (
          <Section title="追加するタグ" count={diff.tags.length}>
            {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- fieldset の legend は余白がそろわない */}
            <div role="group" aria-label="追加するタグ">
              {diff.tags.map(({ tag, replaces }) => (
                <label
                  key={tag}
                  className="grid cursor-pointer grid-cols-[18px_minmax(0,1fr)] items-center gap-x-2.5 py-1.5"
                >
                  <input
                    type="checkbox"
                    className="accent-acc"
                    aria-label={tag}
                    checked={selection.tags.includes(tag)}
                    onChange={(event) => toggleTag(tag, event.target.checked)}
                  />
                  <span className="flex flex-wrap items-center gap-2">
                    {chip(tag)}
                    {replaces.length > 0 && (
                      <>
                        <span className="text-caption text-ink-3">置き換え</span>
                        {replaces.map((old) => (
                          <span key={old} className="text-ink-3 [&_*]:line-through">
                            {chip(old)}
                          </span>
                        ))}
                      </>
                    )}
                  </span>
                </label>
              ))}
            </div>
          </Section>
        )}
        {view.fixed.length > 0 && (
          <Section title="変更なし" count={view.fixed.length}>
            {view.fixed.map((row) => (
              <FixedRow key={row.field} row={row} />
            ))}
          </Section>
        )}
        {diff.presentTags.length > 0 && (
          <details className="mt-2 text-secondary text-ink-2">
            <summary className="cursor-pointer py-1 font-sans">
              適用済みのタグ（{diff.presentTags.length}）
            </summary>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {diff.presentTags.map((tag) => (
                <span key={tag}>{chip(tag)}</span>
              ))}
            </div>
          </details>
        )}
      </div>
      {error && (
        <p
          className="mx-[18px] mb-3 shrink-0 text-caption text-[color:var(--r-coral)]"
          role="alert"
        >
          {error}
        </p>
      )}
      <ModalFooter>
        <span className="mr-auto font-mono text-mono text-ink-2">{count} 件を選択</span>
        <Button variant="quiet" size="md" softDisabled={busy} onClick={close}>
          キャンセル
        </Button>
        {stale ? (
          <Button variant="primary" size="md" softDisabled={busy} onClick={onRefetch}>
            取得し直す
          </Button>
        ) : (
          <Button variant="primary" size="md" softDisabled={busy || count === 0} onClick={onApply}>
            選択内容を適用
          </Button>
        )}
      </ModalFooter>
    </Modal>
  );
}

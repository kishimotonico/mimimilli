import { useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import type { NormalizedTag, Work } from "@mimimilli/shared";
import { sortTagsForDisplay } from "../../../../entities/work/sortTagsForDisplay";
import Tag from "../../../../entities/work/ui/Tag";
import { useTagPrefixes } from "../../../../entities/tag/useTagPrefixes";
import { tagPrefixDefinition } from "../../../../entities/tag/tagPrefixDefinition";
import ConfirmDialog from "../../../../shared/ui/dialog/ConfirmDialog";
import { TagAddPopover } from "./TagAddPopover";

// 先頭に出すタグの数。残りは「+N」を押すと全部出る。
const COLLAPSED_TAG_LIMIT = 8;

/**
 * 保存の結果。busy は別の保存中で受け付けなかった、blocked は正本が読めず編集を止めた。
 * failed の conflict は、基準にした値が他で変わっていた（409 や、取り消す相手が見つからない）
 */
export type SaveResult =
  | { status: "saved" }
  | { status: "busy" }
  | { status: "blocked"; message: string }
  | { status: "failed"; message: string; conflict: boolean };

/** タグを編集する側（作品ページの編集フック）が渡す操作。右ペインは渡さない */
export interface WorkTagsEditing {
  canEdit: boolean;
  /** 保存中。入口は押せない見た目にし、フォーカスは残す */
  isSaving: boolean;
  suggestions: string[];
  confirmingRemoveTag: NormalizedTag | null;
  addTag: (raw: string) => Promise<SaveResult>;
  /** 保護タグなら確認待ちにして null を返す（外すのは confirmRemoveTag） */
  requestRemoveTag: (tag: NormalizedTag) => Promise<SaveResult | null>;
  confirmRemoveTag: () => Promise<SaveResult>;
  cancelRemoveTag: () => void;
}

interface WorkTagsProps {
  work: Work;
  /** タグチップクリック時のハンドラ（絞り込み遷移。ADR-0013） */
  onTagClick: (tag: NormalizedTag, opts: { ctrlKey: boolean; metaKey: boolean }) => void;
  /** 渡すとチップの内側の × と末尾の ＋ で編集できる（作品ページ）。右ペインは渡さない */
  editing?: WorkTagsEditing;
}

/** 作品のタグ列。押すと絞り込み、editing があればその場で足し外しする。 */
export function WorkTags({ work, onTagClick, editing }: WorkTagsProps) {
  const [areAllVisible, setAreAllVisible] = useState(false);
  const [removingTag, setRemovingTag] = useState<NormalizedTag | null>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const { tagPrefixes } = useTagPrefixes();
  const sortedTags = sortTagsForDisplay(work.tags, tagPrefixes);
  const hiddenCount = Math.max(0, sortedTags.length - COLLAPSED_TAG_LIMIT);
  const visibleTags = areAllVisible ? sortedTags : sortedTags.slice(0, COLLAPSED_TAG_LIMIT);

  if (sortedTags.length === 0 && !editing) return null;

  const canEdit = editing?.canEdit === true;

  // 外したチップは消えるので、フォーカスが残る場所として ＋ へ移す
  const afterRemove = (result: SaveResult | null) => {
    if (result?.status === "saved") addButtonRef.current?.focus({ preventScroll: true });
  };

  const remove = async (tag: NormalizedTag) => {
    if (!editing || editing.isSaving) return;
    setRemovingTag(tag);
    try {
      afterRemove(await editing.requestRemoveTag(tag));
    } finally {
      setRemovingTag(null);
    }
  };

  return (
    <div className="mle-prv__tags">
      {visibleTags.map((tag) => (
        <Tag
          key={tag}
          tag={tag}
          definition={tagPrefixDefinition(tag, tagPrefixes)}
          onClick={(opts) => onTagClick(tag, opts)}
          ariaLabel={`タグ「${tag}」で絞り込む`}
          onRemove={canEdit || removingTag === tag ? () => void remove(tag) : undefined}
          removeDisabled={editing?.isSaving}
          pending={removingTag === tag}
        />
      ))}
      {hiddenCount > 0 && !areAllVisible && (
        <button
          type="button"
          className="inline-flex h-5 cursor-pointer items-center rounded-1 bg-paper-2 px-[7px] font-mono text-mono text-ink-2 hover:bg-paper-3"
          aria-label={`残り${hiddenCount}個のタグを表示`}
          onClick={() => setAreAllVisible(true)}
        >
          +{hiddenCount}
        </button>
      )}
      {editing && (
        <TagAddPopover
          triggerRef={addButtonRef}
          suggestions={editing.suggestions}
          excludeTags={work.tags}
          disabled={!canEdit || editing.isSaving}
          onSelect={(tag) =>
            void editing.addTag(tag).then((result) => {
              if (result.status === "saved") setAreAllVisible(true);
            })
          }
        />
      )}
      <AnimatePresence>
        {editing?.confirmingRemoveTag && (
          <ConfirmDialog
            title="保護タグを外す"
            message={`「${editing.confirmingRemoveTag}」は保護されたタグです。外しますか？`}
            confirmLabel="外す"
            onConfirm={() => {
              const tag = editing.confirmingRemoveTag;
              setRemovingTag(tag);
              void editing
                .confirmRemoveTag()
                .then(afterRemove)
                .finally(() => setRemovingTag(null));
            }}
            onCancel={editing.cancelRemoveTag}
            fallbackFocus={() => addButtonRef.current}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

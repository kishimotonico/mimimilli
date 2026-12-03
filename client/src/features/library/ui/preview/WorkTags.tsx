import { useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import type { NormalizedTag, Work } from "@mimimilli/shared";
import { sortTagsForDisplay } from "../../../../entities/work/sortTagsForDisplay";
import Tag from "../../../../entities/work/ui/Tag";
import { useTagPrefixes } from "../../../../entities/tag/useTagPrefixes";
import { tagPrefixDefinition } from "../../../../entities/tag/tagPrefixDefinition";
import ConfirmDialog from "../../../../shared/ui/dialog/ConfirmDialog";
import { TagAddPopover } from "./TagAddPopover";
import type { SaveResult, WorkTagsEditing } from "./useWorkPageEditor";

// 先頭に出すタグの数。残りは「+N」を押すと全部出る。
const COLLAPSED_TAG_LIMIT = 8;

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
        <Tag
          tag={`+${hiddenCount}`}
          ariaLabel={`残り${hiddenCount}個のタグを表示`}
          onClick={() => setAreAllVisible(true)}
        />
      )}
      {editing && (
        <TagAddPopover
          triggerRef={addButtonRef}
          suggestions={editing.suggestions}
          excludeTags={work.tags}
          disabled={!canEdit || editing.isSaving}
          onSelect={(tag) => void editing.addTag(tag)}
        />
      )}
      <AnimatePresence>
        {editing?.confirmingRemoveTag && (
          <ConfirmDialog
            title="保護タグの削除"
            message={`「${editing.confirmingRemoveTag}」は保護されたタグです。削除しますか？`}
            confirmLabel="削除する"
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

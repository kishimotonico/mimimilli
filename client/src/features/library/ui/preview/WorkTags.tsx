import { useState } from "react";
import type { NormalizedTag, Work } from "@mimimilli/shared";
import { sortTagsForDisplay } from "../../../../entities/work/sortTagsForDisplay";
import Tag from "../../../../entities/work/ui/Tag";
import { useTagPrefixes } from "../../../../entities/tag/useTagPrefixes";
import { tagPrefixDefinition } from "../../../../entities/tag/tagPrefixDefinition";

// 先頭に出すタグの数。残りは「+N」を押すと全部出る。
const COLLAPSED_TAG_LIMIT = 8;

interface WorkTagsProps {
  work: Work;
  /** タグチップクリック時のハンドラ（絞り込み遷移。ADR-0013） */
  onTagClick: (tag: NormalizedTag, opts: { ctrlKey: boolean; metaKey: boolean }) => void;
}

/** 作品のタグ列。表示と絞り込みだけで、編集の操作は持たない。 */
export function WorkTags({ work, onTagClick }: WorkTagsProps) {
  const [areAllVisible, setAreAllVisible] = useState(false);
  const { tagPrefixes } = useTagPrefixes();
  const sortedTags = sortTagsForDisplay(work.tags, tagPrefixes);
  const hiddenCount = Math.max(0, sortedTags.length - COLLAPSED_TAG_LIMIT);
  const visibleTags = areAllVisible ? sortedTags : sortedTags.slice(0, COLLAPSED_TAG_LIMIT);

  if (sortedTags.length === 0) return null;

  return (
    <div className="mle-prv__tags">
      {visibleTags.map((tag) => (
        <Tag
          key={tag}
          tag={tag}
          definition={tagPrefixDefinition(tag, tagPrefixes)}
          onClick={(opts) => onTagClick(tag, opts)}
          ariaLabel={`タグ「${tag}」で絞り込む`}
        />
      ))}
      {hiddenCount > 0 && !areAllVisible && (
        <Tag
          tag={`+${hiddenCount}`}
          ariaLabel={`残り${hiddenCount}個のタグを表示`}
          onClick={() => setAreAllVisible(true)}
        />
      )}
    </div>
  );
}

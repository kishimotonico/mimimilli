import {
  parseTag,
  resolveTagPrefix,
  type LibraryQuery,
  type NormalizedTag,
  type TagPrefix,
} from "@mimimilli/shared";
import { queryChips, type QueryChip } from "../../../entities/library/queryChips";
import { tagPrefixColorToCss } from "../../../entities/work/tagPrefixColor";
import type { GroupValueScope } from "../model/useGroupValuesQuery";
import FilterChipAddButton from "./FilterChipAddButton";
import type { SaveOffer } from "../model/saveSearch";
import { I } from "../../../shared/ui/Icon";
import IconButton from "../../../shared/ui/IconButton";
import { SHORTCUTS } from "../../../shared/lib/shortcuts";

// 今の検索条件のチップ列（ADR-0049）。タグは × で外せ、「＋絞り込み」で足せる。ほかの条件（キーワード・期間・長さ・
// お気に入り・エラー・条件式）は chipText の文言で読み取りだけ。欄の間は AND。グループの値はチップではなくパンくずで扱う（ADR-0041）。

export interface FilterChipBandProps {
  tagPrefixes: TagPrefix[];
  /** 今の検索条件 */
  query: LibraryQuery;
  /** 「＋絞り込み」の候補を数える母集団（開いている一覧の今の検索条件・値） */
  groupValueScope?: GroupValueScope;
  onAddTag: (tag: NormalizedTag) => void;
  onRemoveChip: (chip: QueryChip) => void;
  /** 絞り込み後の作品件数。作品一覧を出さない結果面では undefined */
  worksTotal?: number;
  /** 作品の選択。2件以上のとき、件数表示を選択の件数に替えて解除の × を出す */
  selection?: { count: number; onClear: () => void };
  /** 値一覧ペインのグループ分けの名前と件数。指定時は作品件数の代わりに出す */
  valueList?: { label: string; count: number };
  /** 保存の操作。出すものは状態で決まる（ADR-0041） */
  save?: {
    offer: SaveOffer;
    folderName: string;
    onSave: () => void;
    onOverwrite: () => void;
  };
}

function FilterChip({
  tag,
  negated,
  tagPrefixes,
  onRemove,
}: {
  tag: string;
  negated: boolean;
  tagPrefixes: TagPrefix[];
  onRemove: () => void;
}) {
  const parsed = tag.endsWith("/*") ? null : parseTag(tag as NormalizedTag);
  const annotated = parsed?.kind === "annotated" ? parsed : null;
  return (
    <span className="mll-tagband__chip relative">
      <span className="lbl">
        {negated && <i className="not">NOT </i>}
        {annotated ? (
          <>
            <b
              style={{
                color: tagPrefixColorToCss(resolveTagPrefix(annotated.prefix, tagPrefixes).color),
              }}
            >
              {tag.slice(0, annotated.prefix.length + 1)}
            </b>
            {annotated.value}
          </>
        ) : (
          tag
        )}
      </span>
      <button type="button" className="x" aria-label={`${tag}を解除`} onClick={onRemove}>
        <I.x size={9} />
      </button>
    </span>
  );
}

export default function FilterChipBand({
  tagPrefixes,
  query,
  groupValueScope,
  onAddTag,
  onRemoveChip,
  worksTotal,
  selection,
  valueList,
  save,
}: FilterChipBandProps) {
  const chips = queryChips(query);
  const selectedTags = query.tags.all.flatMap((term) => (term.kind === "tag" ? [term.tag] : []));
  const isValueListPane = valueList !== undefined;
  const selectedCount = selection && selection.count >= 2 ? selection.count : null;
  return (
    <div className="mll-tagband">
      {chips.map((chip) => {
        if (chip.field !== "tags") {
          return (
            <span key={`${chip.field}:${chip.text}`} className="mll-tagband__chip is-readonly">
              <span className="lbl">{chip.text}</span>
            </span>
          );
        }
        const term = query.tags[chip.side][chip.index]!;
        const text = term.kind === "tag" ? term.tag : `${term.path}/*`;
        return (
          <FilterChip
            key={`${chip.side}:${text}`}
            tag={text}
            negated={chip.side === "none"}
            tagPrefixes={tagPrefixes}
            onRemove={() => onRemoveChip(chip)}
          />
        );
      })}
      {groupValueScope && (
        <FilterChipAddButton
          tagPrefixes={tagPrefixes}
          selectedTags={selectedTags}
          scope={groupValueScope}
          onAddValue={onAddTag}
        />
      )}
      <div className="mll-tagband__tail">
        {save?.offer === "overwrite" && (
          <button type="button" className="mll-tagband__save" onClick={save.onOverwrite}>
            {`「${save.folderName}」を上書き`}
          </button>
        )}
        {save?.offer === "overwrite" && (
          <button type="button" className="mll-tagband__save" onClick={save.onSave}>
            別名で保存
          </button>
        )}
        {save?.offer === "save" && (
          <button type="button" className="mll-tagband__save" onClick={save.onSave}>
            <I.bookmark size={12} />
            検索を保存
          </button>
        )}
        {isValueListPane ? (
          <span className="mll-tagband__count">
            {valueList.label} {valueList.count} 件
          </span>
        ) : selectedCount !== null ? (
          <>
            <span className="mll-tagband__count is-selection">
              {worksTotal != null ? `${selectedCount} / ${worksTotal}` : selectedCount} 件を選択
            </span>
            <IconButton
              icon={I.x}
              size="xs"
              tone="muted"
              label="選択を解除"
              shortcut={SHORTCUTS.clearSelection}
              onClick={selection?.onClear}
            />
          </>
        ) : (
          worksTotal != null && <span className="mll-tagband__count">{worksTotal} 件</span>
        )}
      </div>
    </div>
  );
}

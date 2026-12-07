import type { LibraryQuery, NormalizedTag, TagPrefix } from "@mimimilli/shared";
import { isModifiedChip, queryChips, type QueryChip } from "../../../entities/library/queryChips";
import { tagPrefixTextColor } from "../../../entities/work/tagPrefixColor";
import Chip, { ChipSegments } from "../../../shared/ui/chip/Chip";
import TagText from "../../../shared/ui/TagText";
import type { GroupValueScope } from "../model/useGroupValuesQuery";
import FilterChipAddButton from "./FilterChipAddButton";
import type { SaveOffer } from "../model/saveSearch";
import { I } from "../../../shared/ui/Icon";
import IconButton from "../../../shared/ui/IconButton";
import { SHORTCUTS } from "../../../shared/lib/shortcuts";

// 今の検索条件のチップ列（ADR-0049）。全部のチップに × があり、保存と違うチップには点が付く。含むタグは値札、
// 除外のタグ・条件式は左に演算子のセルを持つ1つの角丸、ほかは「種類: 値」。「＋絞り込み」でタグを足せる。
// 欄の間は AND。グループの値はチップではなくパンくずで扱う（ADR-0041）。

export interface FilterChipBandProps {
  tagPrefixes: TagPrefix[];
  /** 今の検索条件 */
  query: LibraryQuery;
  /** 開いている定義の検索条件。保存と違うチップを見分ける */
  savedQuery: LibraryQuery;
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

/** タグの文字列は省いて出す（16em の幅に収まる字数） */
const TAG_MAX_CHARS = 24;

function QueryChipView({
  chip,
  query,
  savedQuery,
  tagPrefixes,
  onRemove,
}: {
  chip: QueryChip;
  query: LibraryQuery;
  savedQuery: LibraryQuery;
  tagPrefixes: TagPrefix[];
  onRemove: () => void;
}) {
  const common = {
    modified: isModifiedChip(chip, query, savedQuery),
    onRemove,
    removeLabel: `${chip.text}を解除`,
  };
  switch (chip.field) {
    case "tags": {
      const term = query.tags[chip.side][chip.index]!;
      const text = term.kind === "tag" ? term.tag : `${term.path}/*`;
      const tag = (
        <span className="mll-chip__value">
          <TagText
            tag={text}
            prefixColor={tagPrefixTextColor(text, tagPrefixes)}
            maxChars={TAG_MAX_CHARS}
          />
        </span>
      );
      if (chip.side === "all") {
        return (
          <Chip variant="tag" {...common} removeLabel={`${text}を解除`}>
            {tag}
          </Chip>
        );
      }
      return (
        <Chip variant="operator" cell="NOT" {...common} removeLabel={`${text}を解除`}>
          <span className="mll-chip__head">タグ:</span>
          {tag}
        </Chip>
      );
    }
    case "keyword":
      return (
        <Chip variant="label" icon={I.search} {...common}>
          <ChipSegments segments={chip.segments} head={false} />
        </Chip>
      );
    case "extra":
      return (
        <Chip variant="operator" cell="条件式" maxWidth="expression" {...common}>
          <ChipSegments segments={chip.segments} head={false} />
        </Chip>
      );
    case "added":
    case "lastPlayed":
      return (
        <Chip
          variant="label"
          maxWidth={
            chip.segments.some((segment) => segment.text.includes("〜")) ? "none" : "default"
          }
          {...common}
        >
          <ChipSegments segments={chip.segments} head />
        </Chip>
      );
    default:
      return (
        <Chip variant="label" {...common}>
          <ChipSegments segments={chip.segments} head />
        </Chip>
      );
  }
}

function chipKey(chip: QueryChip, query: LibraryQuery): string {
  if (chip.field !== "tags") return `${chip.field}:${chip.text}`;
  const term = query.tags[chip.side][chip.index]!;
  return `${chip.side}:${term.kind === "tag" ? term.tag : term.path + "/*"}`;
}

export default function FilterChipBand({
  tagPrefixes,
  query,
  savedQuery,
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
      {chips.map((chip) => (
        <QueryChipView
          key={chipKey(chip, query)}
          chip={chip}
          query={query}
          savedQuery={savedQuery}
          tagPrefixes={tagPrefixes}
          onRemove={() => onRemoveChip(chip)}
        />
      ))}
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

import { useId, useState } from "react";
import type { GroupBy, GroupSortId, LibraryQuery, TagPrefix } from "@mimimilli/shared";
import { useLibraryActions } from "../../../entities/library/model/libraryNavigationHooks";
import { getGroupByLabel } from "../../../entities/library/smartFolderDefinitions";
import { tagPrefixTextColor } from "../../../entities/work/tagPrefixColor";
import Chip from "../../../shared/ui/chip/Chip";
import TagText from "../../../shared/ui/TagText";
import { buildFilterTag } from "../model/libraryPresentation";
import GroupValuePopover from "./GroupValuePopover";

export interface SelectedGroupValue {
  groupBy: GroupBy;
  groupSort: GroupSortId;
  value: string;
}

interface SelectedValueChipProps {
  selected: SelectedGroupValue;
  tagPrefixes: TagPrefix[];
  /** 今の検索条件。兄弟の値の母集団として、開くときの値を使う */
  query: LibraryQuery;
  /** 開いている定義の検索条件 */
  definition: LibraryQuery;
}

/** バーの先頭の、選んだグループの値。タグのグループは値札、追加年は角丸。▾ で兄弟の値、× で値一覧へ戻る */
export default function SelectedValueChip({
  selected,
  tagPrefixes,
  query,
  definition,
}: SelectedValueChipProps) {
  const actions = useLibraryActions();
  const triggerId = useId();
  const [open, setOpen] = useState(false);
  const [siblingQuery, setSiblingQuery] = useState<LibraryQuery>(query);
  const { groupBy, groupSort, value } = selected;
  const isYear = groupBy.kind === "addedYear";
  const tag = isYear ? null : buildFilterTag(groupBy, value);
  const label = isYear ? `追加日: ${value}年` : tag!;
  const trigger = {
    id: triggerId,
    label: `${label}（兄弟の値を開く）`,
    caret: true,
    onClick: () => {
      setSiblingQuery(query);
      setOpen((current) => !current);
    },
  };
  const common = {
    className: "is-selected-value",
    open,
    trigger,
    onRemove: () => actions.backToValueList(),
    removeLabel: "値一覧へ戻る",
  };
  return (
    <>
      {tag !== null ? (
        <Chip variant="tag" {...common}>
          <span className="mll-chip__value">
            <TagText tag={tag} prefixColor={tagPrefixTextColor(tag, tagPrefixes)} maxChars={24} />
          </span>
        </Chip>
      ) : (
        <Chip variant="label" {...common}>
          <span className="mll-chip__head">追加日:</span>
          <span className="mll-chip__value">{`${value}年`}</span>
        </Chip>
      )}
      <GroupValuePopover
        placement="below"
        open={open}
        triggerId={triggerId}
        list={{
          scope: { query: siblingQuery, definition },
          groupBy,
          groupSort,
          groupByLabel: getGroupByLabel(groupBy, tagPrefixes),
          selectedValue: value,
          onSelectValue: actions.selectGroupValue,
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

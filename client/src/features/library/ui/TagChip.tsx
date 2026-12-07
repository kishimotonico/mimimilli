import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { LibraryQuery, TagPrefix, TagTerm } from "@mimimilli/shared";
import { samePrefixRows } from "../../../entities/library/model/tagCandidates";
import { removeChip, type QueryChip } from "../../../entities/library/queryChips";
import type { TagSide } from "../../../entities/library/model/queryEdits";
import { tagPrefixTextColor } from "../../../entities/work/tagPrefixColor";
import Chip from "../../../shared/ui/chip/Chip";
import {
  MotionPopoverRoot,
  PopoverPopup,
  useMotionPopover,
} from "../../../shared/ui/popover/MotionPopover";
import { popoverListItemClass } from "../../../shared/ui/popover/popoverStyles";
import TagText from "../../../shared/ui/TagText";
import { useGroupsResponseQuery } from "../model/useGroupValuesQuery";

/** タグの文字列は省いて出す（16em の幅に収まる字数） */
const TAG_MAX_CHARS = 24;
const TAG_GROUP_BY = { kind: "tag" } as const;

interface TagChipProps {
  chip: QueryChip & { field: "tags" };
  term: TagTerm;
  side: TagSide;
  modified: boolean;
  tagPrefixes: TagPrefix[];
  query: LibraryQuery;
  definition: LibraryQuery;
  onRemove: () => void;
  onReplace: (from: { side: TagSide; term: TagTerm }, to: TagTerm) => void;
}

/** 含むタグ（値札）・NOT のタグ・パターンのチップ。本文を押すと、同じ prefix のほかのタグとパターンへ置き換えられる */
export default function TagChip({
  chip,
  term,
  side,
  modified,
  tagPrefixes,
  query,
  definition,
  onRemove,
  onReplace,
}: TagChipProps) {
  const triggerId = useId();
  const [open, setOpen] = useState(false);
  const [scopeQuery, setScopeQuery] = useState(query);
  const text = term.kind === "tag" ? term.tag : `${term.path}/*`;
  const popover = useMotionPopover({
    open,
    ids: { trigger: triggerId },
    positioning: { placement: "bottom-start" },
    onOpenChange: ({ open: next }) => setOpen(next),
  });
  const body = (
    <>
      {side === "none" && <span className="mll-chip__head">タグ:</span>}
      <span className="mll-chip__value">
        <TagText
          tag={text}
          prefixColor={tagPrefixTextColor(text, tagPrefixes)}
          maxChars={TAG_MAX_CHARS}
        />
      </span>
    </>
  );
  const common = {
    modified,
    open,
    onRemove,
    removeLabel: `${text}を解除`,
    trigger: {
      id: triggerId,
      controls: popover.contentId,
      label: `${text}（同じ prefix のタグへ置き換える）`,
      onClick: () => {
        setScopeQuery(removeChip(query, chip));
        setOpen((current) => !current);
      },
    },
  };
  return (
    <>
      {side === "all" ? (
        <Chip variant="tag" {...common}>
          {body}
        </Chip>
      ) : (
        <Chip variant="operator" cell="NOT" {...common}>
          {body}
        </Chip>
      )}
      <MotionPopoverRoot handle={popover}>
        <PopoverPopup
          className="w-max min-w-[260px] max-w-[380px] p-1"
          aria-label={`${text}と同じ prefix のタグ`}
        >
          <SamePrefixList
            term={term}
            scopeQuery={scopeQuery}
            definition={definition}
            tagPrefixes={tagPrefixes}
            onPick={(to) => {
              popover.closeAndReturn();
              onReplace({ side, term }, to);
            }}
          />
        </PopoverPopup>
      </MotionPopoverRoot>
    </>
  );
}

function SamePrefixList({
  term,
  scopeQuery,
  definition,
  tagPrefixes,
  onPick,
}: {
  term: TagTerm;
  scopeQuery: LibraryQuery;
  definition: LibraryQuery;
  tagPrefixes: TagPrefix[];
  onPick: (to: TagTerm) => void;
}) {
  const response = useGroupsResponseQuery(
    TAG_GROUP_BY,
    { query: scopeQuery, definition },
    "count-desc",
  );
  const rows = useMemo(
    () =>
      response.data ? samePrefixRows(term, response.data.items, response.data.paths ?? []) : [],
    [response.data, term],
  );
  const listRef = useRef<HTMLDivElement>(null);
  // 開いた時点で項目が無かった（取得中だった）ときは、枠にフォーカスが残る。枠は tabbable でないので、ダイアログの中ではTabが項目へ進まない。
  // 項目が出たら、枠から先頭の項目へ移す（取得済みで開いたときと同じ）
  const hasRows = rows.length > 0;
  useEffect(() => {
    const list = listRef.current;
    if (!hasRows || !list) return;
    const frame = list.closest<HTMLElement>("[data-part=content]");
    if (frame && document.activeElement === frame) {
      list.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    }
  }, [hasRows]);
  if (response.isLoading) return <p className="px-2 py-1.5 text-ink-2">読み込み中</p>;
  if (response.isError) return <p className="px-2 py-1.5 text-ink-2">取得できませんでした</p>;
  if (rows.length === 0) {
    return <p className="px-2 py-1.5 text-ink-2">同じ prefix のタグはありません</p>;
  }
  return (
    <div className="max-h-[260px] overflow-y-auto" ref={listRef}>
      {rows.map((row) => (
        <button
          key={row.text}
          type="button"
          className={popoverListItemClass}
          onClick={() => onPick(row.term)}
        >
          <span className={row.term.kind === "under" ? "shrink-0" : "min-w-0 truncate"}>
            <TagText
              tag={row.text}
              prefixColor={tagPrefixTextColor(row.text, tagPrefixes)}
              maxChars={28}
            />
          </span>
          {row.term.kind === "under" && (
            <span className="min-w-0 truncate text-ink-2">{`${row.term.path}/ で始まるタグすべて`}</span>
          )}
          <span className="ml-auto shrink-0 font-mono text-mono text-ink-2">{row.count ?? ""}</span>
        </button>
      ))}
    </div>
  );
}

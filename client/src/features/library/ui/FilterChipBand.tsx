import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LibraryQuery, TagPrefix, TagTerm } from "@mimimilli/shared";
import { termKey, type TagSide } from "../../../entities/library/model/queryEdits";
import { isModifiedChip, queryChips, type QueryChip } from "../../../entities/library/queryChips";
import Chip, { ChipSegments } from "../../../shared/ui/chip/Chip";
import type { GroupValueScope } from "../model/useGroupValuesQuery";
import { AnimatePresence } from "motion/react";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";
import AddTagButton from "./AddTagButton";
import QueryFilterModal from "./QueryFilterModal";
import SelectedValueChip, { type SelectedGroupValue } from "./SelectedValueChip";
import TagChip from "./TagChip";
import { useChipEditor } from "../../../entities/library/ui/chipEditors/useChipEditor";
import type { EditableField } from "../../../entities/library/ui/chipEditors";
import type { SaveOp } from "../model/saveSearch";
import { I } from "../../../shared/ui/Icon";
import IconButton from "../../../shared/ui/IconButton";
import { SHORTCUTS } from "../../../shared/lib/shortcuts";
import {
  MotionPopoverRoot,
  MotionPopoverTrigger,
  PopoverPopup,
  useMotionPopover,
} from "../../../shared/ui/popover/MotionPopover";
import { popoverListItemClass } from "../../../shared/ui/popover/popoverStyles";

// 絞り込みのバー（ADR-0049）。左から選んだ値・今の検索条件のチップ・「＋タグ」、右端に保存の操作と件数。
// 全部のチップに × があり、保存と違うチップには点が付く。含むタグは値札、NOT のタグ・条件式は左に演算子のセルを持つ
// 1つの角丸、ほかは「種類: 値」。チップは折り返し、入り切らないときは先に保存の操作を「保存 ▾」にまとめる。
// 欄の間は AND。グループの値は先頭のチップで扱い、パンくずには押せない文字で出す（ADR-0041）。

export interface FilterChipBandProps {
  tagPrefixes: TagPrefix[];
  /** 今の検索条件 */
  query: LibraryQuery;
  /** 開いている定義の検索条件。保存と違うチップを見分ける */
  savedQuery: LibraryQuery;
  /** 「＋タグ」の候補を数える母集団（開いている一覧の今の検索条件・値） */
  groupValueScope?: GroupValueScope;
  /** 選んだグループの値。作品一覧のときだけ */
  selectedValue?: SelectedGroupValue;
  /** 条件のモーダル（「条件」のボタン）を開くための、今の一覧。無ければボタンを出さない */
  conditionsView?: ResolvedLibraryView;
  onPlaceTag: (term: TagTerm, side: TagSide) => void;
  onReplaceTag: (from: { side: TagSide; term: TagTerm }, to: TagTerm) => void;
  onRemoveChip: (chip: QueryChip) => void;
  /** 絞り込み後の作品件数。作品一覧を出さない結果面では undefined */
  worksTotal?: number;
  /** 作品の選択。2件以上のとき、件数表示を選択の件数に替えて解除の × を出す */
  selection?: { count: number; onClear: () => void };
  /** 値一覧ペインのグループ分けの名前と件数。指定時は作品件数の代わりに出す */
  valueList?: { label: string; count: number };
  /** 保存の操作。出すものは ops（表示順）で決まる（ADR-0049）。無ければ出さない */
  save?: {
    ops: SaveOp[];
    folderName: string;
    onSave: () => void;
    onOverwrite: () => void;
    onReset: () => void;
  };
}

interface QueryChipViewProps {
  chip: QueryChip;
  query: LibraryQuery;
  savedQuery: LibraryQuery;
  /** タグの置き換え候補を数える母集団 */
  scope: GroupValueScope;
  tagPrefixes: TagPrefix[];
  onRemove: () => void;
  onReplaceTag: FilterChipBandProps["onReplaceTag"];
}

function QueryChipView({
  chip,
  query,
  savedQuery,
  scope,
  tagPrefixes,
  onRemove,
  onReplaceTag,
}: QueryChipViewProps) {
  const modified = isModifiedChip(chip, query, savedQuery);
  if (chip.field === "tags") {
    return (
      <TagChip
        chip={chip}
        term={query.tags[chip.side][chip.index]!}
        side={chip.side}
        modified={modified}
        tagPrefixes={tagPrefixes}
        scope={scope}
        onRemove={onRemove}
        onReplace={onReplaceTag}
      />
    );
  }
  return (
    <EditableFieldChip
      chip={chip as QueryChip & { field: EditableField }}
      query={query}
      modified={modified}
      onRemove={onRemove}
    />
  );
}

/** タグ以外のチップ。本文を押すと、その欄の値だけを直すポップオーバー（ChipEditor）が開く */
function EditableFieldChip({
  chip,
  query,
  modified,
  onRemove,
}: {
  chip: QueryChip & { field: EditableField };
  query: LibraryQuery;
  modified: boolean;
  onRemove: () => void;
}) {
  const editor = useChipEditor(chip.field, query);
  const common = {
    modified,
    // 開いているときは、下書きを効かせずに閉じて外す（履歴は外す1手だけ）
    onRemove: () => {
      editor.abandon();
      onRemove();
    },
    removeLabel: `${chip.text}を解除`,
    open: editor.open,
    trigger: { ...editor.trigger, label: `${chip.text}（値を直す）` },
  };
  let body;
  switch (chip.field) {
    case "keyword":
      body = (
        <Chip variant="label" icon={I.search} {...common}>
          <ChipSegments segments={chip.segments} head={false} />
        </Chip>
      );
      break;
    case "extra":
      body = (
        <Chip variant="operator" cell="条件式" maxWidth="expression" {...common}>
          <ChipSegments segments={chip.segments} head={false} />
        </Chip>
      );
      break;
    case "added":
    case "lastPlayed":
      body = (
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
      break;
    default:
      body = (
        <Chip variant="label" {...common}>
          <ChipSegments segments={chip.segments} head />
        </Chip>
      );
  }
  return (
    <>
      {body}
      {editor.popup}
    </>
  );
}

function chipKey(chip: QueryChip, query: LibraryQuery): string {
  // タグ以外は欄ごとに1つのチップ。値が変わってもチップを作り直さない（ポップオーバーが開いたまま値を直せる）
  if (chip.field !== "tags") return chip.field;
  return `${chip.side}:${termKey(query.tags[chip.side][chip.index]!)}`;
}

/** すでに同じ側（含む・NOT）に入っている項。「＋タグ」の候補では選べない行にする */
function placedKeys(query: LibraryQuery): Set<string> {
  return new Set([
    ...query.tags.all.map((term) => `all:${termKey(term)}`),
    ...query.tags.none.map((term) => `none:${termKey(term)}`),
  ]);
}

type SaveProps = NonNullable<FilterChipBandProps["save"]>;

function opLabel(op: SaveOp, folderName: string): string {
  switch (op) {
    case "reset":
      return "戻す";
    case "overwrite":
      return `「${folderName}」を上書き`;
    case "saveAs":
      return "別名で保存";
    case "save":
      return "検索を保存";
  }
}

function opAction(op: SaveOp, save: SaveProps): () => void {
  switch (op) {
    case "reset":
      return save.onReset;
    case "overwrite":
      return save.onOverwrite;
    default:
      return save.onSave;
  }
}

/** 保存の操作を並べた形。ops の順に出す。measure は幅を測る複製で、検索やテストに当たらないよう別のクラスを付ける */
function SaveButtons({ save, measure = false }: { save: SaveProps; measure?: boolean }) {
  const className = measure ? "mll-tagband__measure-save" : "mll-tagband__save";
  return (
    <>
      {save.ops.map((op) => (
        <button key={op} type="button" className={className} onClick={opAction(op, save)}>
          {op === "save" && <I.bookmark size={12} />}
          {opLabel(op, save.folderName)}
        </button>
      ))}
    </>
  );
}

/** 入り切らないときに、保存の操作を1つにまとめた形 */
function SaveMenu({ save }: { save: SaveProps }) {
  const [open, setOpen] = useState(false);
  const popover = useMotionPopover({
    open,
    onOpenChange: ({ open: next }) => setOpen(next),
    positioning: { placement: "bottom-end" },
  });
  const run = (action: () => void) => {
    popover.closeAndReturn();
    action();
  };
  return (
    <MotionPopoverRoot handle={popover}>
      <MotionPopoverTrigger>
        <button type="button" className="mll-tagband__save">
          保存
          <span aria-hidden="true">▾</span>
        </button>
      </MotionPopoverTrigger>
      <PopoverPopup className="w-max p-1" aria-label="保存">
        {save.ops.map((op) => (
          <button
            key={op}
            type="button"
            className={popoverListItemClass}
            onClick={() => run(opAction(op, save))}
          >
            {opLabel(op, save.folderName)}
          </button>
        ))}
      </PopoverPopup>
    </MotionPopoverRoot>
  );
}

/** 右端の保存の操作を畳むか。最後の行で、最後のチップ（「＋タグ」）の右に、全部並べた右端が入るかを測る。
 *  畳んだあとも同じ計測用の幅で決めるので、畳みと展開が往復しない */
function useFoldSave(enabled: boolean) {
  const barRef = useRef<HTMLDivElement>(null);
  const lastRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [folded, setFolded] = useState(false);
  const measureNow = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const bar = barRef.current;
    const last = lastRef.current;
    const measure = measureRef.current;
    if (!enabled || !bar || !last || !measure) {
      measureNow.current = () => setFolded(false);
      measureNow.current();
      return;
    }
    measureNow.current = () => {
      const style = getComputedStyle(bar);
      const innerRight = bar.getBoundingClientRect().right - (parseFloat(style.paddingRight) || 0);
      const free =
        innerRight - last.getBoundingClientRect().right - (parseFloat(style.columnGap) || 0);
      setFolded(free < measure.offsetWidth);
    };
    measureNow.current();
    const observer = new ResizeObserver(() => measureNow.current());
    observer.observe(bar);
    observer.observe(last);
    observer.observe(measure);
    return () => observer.disconnect();
  }, [enabled]);
  // 最後のチップが外れて「＋タグ」が左へ動いても、各要素の大きさは変わらない。描画のたびに測り直す
  useLayoutEffect(() => measureNow.current());
  return { barRef, lastRef, measureRef, folded };
}

export default function FilterChipBand({
  tagPrefixes,
  query,
  savedQuery,
  groupValueScope,
  selectedValue,
  conditionsView,
  onPlaceTag,
  onReplaceTag,
  onRemoveChip,
  worksTotal,
  selection,
  valueList,
  save,
}: FilterChipBandProps) {
  const chips = queryChips(query);
  const chipScope: GroupValueScope = {
    query,
    definition: savedQuery,
    group: groupValueScope?.group,
  };
  const known = useMemo(() => [...query.tags.all, ...query.tags.none], [query.tags]);
  const isValueListPane = valueList !== undefined;
  const selectedCount = selection && selection.count >= 2 ? selection.count : null;
  const { barRef, lastRef, measureRef, folded } = useFoldSave(save !== undefined);
  const [conditionsOpen, setConditionsOpen] = useState(false);

  const countPart = (measure: boolean) => {
    const count = measure ? "mll-tagband__measure-count" : "mll-tagband__count";
    return isValueListPane ? (
      <span className={count}>
        {valueList.label} {valueList.count} 件
      </span>
    ) : selectedCount !== null ? (
      <>
        <span className={`${count} is-selection`}>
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
      worksTotal != null && <span className={count}>{worksTotal} 件</span>
    );
  };

  return (
    <div className="mll-tagband" ref={barRef}>
      <AnimatePresence>
        {conditionsOpen && conditionsView && (
          <QueryFilterModal
            key="conditions"
            view={conditionsView}
            tagPrefixes={tagPrefixes}
            selectedValue={selectedValue}
            onClose={() => setConditionsOpen(false)}
          />
        )}
      </AnimatePresence>
      {selectedValue && (
        <SelectedValueChip
          selected={selectedValue}
          tagPrefixes={tagPrefixes}
          query={query}
          definition={savedQuery}
        />
      )}
      {chips.map((chip) => (
        <QueryChipView
          key={chipKey(chip, query)}
          chip={chip}
          query={query}
          savedQuery={savedQuery}
          scope={chipScope}
          tagPrefixes={tagPrefixes}
          onRemove={() => onRemoveChip(chip)}
          onReplaceTag={onReplaceTag}
        />
      ))}
      <div className="mll-tagband__last" ref={lastRef}>
        {groupValueScope && (
          <AddTagButton
            tagPrefixes={tagPrefixes}
            scope={groupValueScope}
            placed={placedKeys(query)}
            known={known}
            onPlace={onPlaceTag}
          />
        )}
        {conditionsView && (
          <button
            type="button"
            className="mll-tagband__addtag"
            data-conditions-button
            onClick={() => setConditionsOpen(true)}
          >
            <I.sliders size={13} />
            条件
          </button>
        )}
      </div>
      <div className="mll-tagband__tail">
        {save && (folded ? <SaveMenu save={save} /> : <SaveButtons save={save} />)}
        {countPart(false)}
      </div>
      {save && (
        <div className="mll-tagband__measure" ref={measureRef} aria-hidden="true" inert>
          <SaveButtons save={save} measure />
          {countPart(true)}
        </div>
      )}
    </div>
  );
}

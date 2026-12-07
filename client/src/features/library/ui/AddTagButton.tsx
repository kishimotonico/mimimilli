import { Combobox, createListCollection, useCombobox } from "@ark-ui/react/combobox";
import { Portal } from "@ark-ui/react/portal";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { TagPrefix, TagTerm } from "@mimimilli/shared";
import {
  candidateKey,
  tagCandidates,
  type TagCandidateRow,
} from "../../../entities/library/model/tagCandidates";
import type { TagSide } from "../../../entities/library/model/queryEdits";
import { tagPrefixTextColor } from "../../../entities/work/tagPrefixColor";
import { cn } from "../../../shared/lib/cn";
import { useLatest } from "../../../shared/lib/useLatest";
import { isComposingKey } from "../../../shared/ui/layer/keys";
import { layerContainer } from "../../../shared/ui/layer/layerDom";
import { layerPositioning } from "../../../shared/ui/layer/layerPositioning";
import { layerPanelClass } from "../../../shared/ui/layer/layerStyles";
import { useCloseOnAnchorScroll } from "../../../shared/ui/layer/useCloseOnAnchorScroll";
import { usePresenceLifetime } from "../../../shared/ui/layer/usePresenceLifetime";
import TagText from "../../../shared/ui/TagText";
import TextInput from "../../../shared/ui/TextInput";
import { useMotionVariants } from "../../../shared/ui/useMotionVariants";
import { useGroupsResponseQuery, type GroupValueScope } from "../model/useGroupValuesQuery";

const TAG_GROUP_BY = { kind: "tag" } as const;
const NO_ROWS: readonly TagCandidateRow[] = [];

interface AddTagButtonProps {
  tagPrefixes: TagPrefix[];
  /** 候補を数える母集団（開いている一覧の今の検索条件・値） */
  scope: GroupValueScope;
  /** すでに同じ側（含む・NOT）に入っている行の candidateKey */
  placed: ReadonlySet<string>;
  /** 今の検索条件に入っているタグ・パターン。NOT にあるタグは値一覧に載らないので、これで候補に補う */
  known: readonly TagTerm[];
  onPlace: (term: TagTerm, side: TagSide) => void;
}

/** 検索条件のバーの「＋タグ」。押すとその位置に入力が開き、先頭に `-` を付けて打つと NOT で足す */
export default function AddTagButton({
  tagPrefixes,
  scope,
  placed,
  known,
  onPlace,
}: AddTagButtonProps) {
  const [editing, setEditing] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  // Enter・Esc で閉じたときだけ、作り直したボタンへフォーカスを戻す（blur で閉じたときは次の操作を奪わない）
  useEffect(() => {
    if (!editing && returnFocus.current) {
      returnFocus.current = false;
      buttonRef.current?.focus({ preventScroll: true });
    }
  }, [editing]);

  if (!editing) {
    return (
      <button
        ref={buttonRef}
        type="button"
        className="mll-tagband__addtag"
        onClick={() => setEditing(true)}
      >
        ＋タグ
      </button>
    );
  }
  return (
    <TagFilterInput
      tagPrefixes={tagPrefixes}
      scope={scope}
      placed={placed}
      known={known}
      onPlace={onPlace}
      onClose={(restoreFocus) => {
        returnFocus.current = restoreFocus;
        setEditing(false);
      }}
    />
  );
}

interface TagFilterInputProps extends AddTagButtonProps {
  /** restoreFocus: 閉じたあと「＋タグ」のボタンへフォーカスを戻す */
  onClose: (restoreFocus: boolean) => void;
}

function TagFilterInput({
  tagPrefixes,
  scope,
  placed,
  known,
  onPlace,
  onClose,
}: TagFilterInputProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState("");
  const response = useGroupsResponseQuery(TAG_GROUP_BY, scope, "count-desc", {
    keepPrevious: true,
  });
  const rows = useMemo(
    () =>
      response.data
        ? tagCandidates(input, response.data.items, response.data.paths ?? [], tagPrefixes, known)
        : NO_ROWS,
    [input, response.data, tagPrefixes, known],
  );
  const collection = useMemo(
    () =>
      createListCollection({
        items: rows.map((row) => ({ row, value: candidateKey(row) })),
        isItemDisabled: (item) => placed.has(item.value),
      }),
    [rows, placed],
  );
  const open = rows.length > 0;
  // 強調する行は入力のたびに先頭へ戻し、矢印で動かした行だけを保つ
  const [highlight, setHighlight] = useState<string | null>(null);
  const firstValue = collection.items.find((item) => !placed.has(item.value))?.value ?? null;
  const highlightedValue =
    highlight !== null &&
    collection.items.some((item) => item.value === highlight && !placed.has(item.value))
      ? highlight
      : firstValue;

  const combobox = useCombobox({
    collection,
    inputValue: input,
    value: [],
    open,
    selectionBehavior: "clear",
    allowCustomValue: true,
    openOnChange: true,
    positioning: layerPositioning({ placement: "bottom-start" }),
    highlightedValue,
    onHighlightChange: (details) => setHighlight(details.highlightedValue),
    onInputValueChange: (details) => {
      setInput(details.inputValue);
      setHighlight(null);
    },
    onSelect: (details) => {
      const item = collection.items.find((candidate) => candidate.value === details.itemValue);
      if (!item) return;
      onClose(true);
      onPlace(item.row.term, item.row.not ? "none" : "all");
    },
  });
  const { present, onExitComplete } = usePresenceLifetime(open);

  useCloseOnAnchorScroll(
    open,
    () => inputRef.current,
    () => onClose(false),
  );

  const latest = useLatest({ onClose });
  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    // 変換中のキーは確定にも閉じにも使わない。Esc は候補が開いていても入力ごと閉じる
    const handle = (event: KeyboardEvent) => {
      if (event.target !== inputRef.current) return;
      if (isComposingKey(event)) {
        event.stopPropagation();
        return;
      }
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      latest.current.onClose(true);
    };
    window.addEventListener("keydown", handle, true);
    return () => window.removeEventListener("keydown", handle, true);
  }, [latest]);

  return (
    <div ref={rootRef} className="mll-tagband__addinput">
      <Combobox.RootProvider value={combobox} present={present}>
        <Combobox.Control>
          <Combobox.Input asChild>
            <TextInput
              ref={inputRef}
              aria-label="タグを足す"
              placeholder="タグ名（-付きで NOT）"
              font="jp"
              surface={1}
              className="h-6 rounded-2 border-acc px-1.5 placeholder:text-ink-2 focus-visible:border-acc"
              onBlur={(event) => {
                const next = event.relatedTarget;
                if (next instanceof Node && rootRef.current?.contains(next)) return;
                onClose(false);
              }}
            />
          </Combobox.Input>
        </Combobox.Control>
        <AnimatePresence onExitComplete={onExitComplete}>
          {open && (
            <CandidatePopup
              key="list"
              rows={collection.items}
              placed={placed}
              tagPrefixes={tagPrefixes}
              container={layerContainer(rootRef.current)}
            />
          )}
        </AnimatePresence>
      </Combobox.RootProvider>
    </div>
  );
}

function CandidatePopup({
  rows,
  placed,
  tagPrefixes,
  container,
}: {
  rows: { row: TagCandidateRow; value: string }[];
  placed: ReadonlySet<string>;
  tagPrefixes: TagPrefix[];
  container: HTMLElement | null;
}) {
  const isPresent = useIsPresent();
  const { layerScale } = useMotionVariants();
  const containerRef = useRef(container);
  return (
    <Portal container={containerRef}>
      <Combobox.Positioner>
        <Combobox.Content asChild>
          <motion.div
            {...layerScale()}
            inert={!isPresent}
            className={cn(
              layerPanelClass,
              "max-h-[280px] min-w-[240px] max-w-[340px] overflow-y-auto p-1",
            )}
          >
            {rows.map((item) => (
              <Combobox.Item
                key={item.value}
                item={item}
                title={
                  item.row.term.kind === "under"
                    ? `${item.row.term.path}/ で始まるタグすべて`
                    : item.row.text
                }
                className="flex min-h-7 w-full min-w-0 cursor-default items-center gap-2 rounded-1 px-2 text-left font-jp text-body text-ink-1 data-[highlighted]:bg-paper-2 data-[highlighted]:text-ink-0 data-[disabled]:text-ink-4"
              >
                {item.row.not && <span className="mll-candidate__not">NOT</span>}
                <Combobox.ItemText
                  className={item.row.term.kind === "under" ? "shrink-0" : "min-w-0 truncate"}
                >
                  <TagText
                    tag={item.row.text}
                    prefixColor={tagPrefixTextColor(item.row.text, tagPrefixes)}
                    maxChars={28}
                  />
                </Combobox.ItemText>
                {item.row.term.kind === "under" && (
                  <span className="min-w-0 truncate text-ink-2">{`${item.row.term.path}/ で始まるタグすべて`}</span>
                )}
                <span className="ml-auto shrink-0 font-mono text-mono text-ink-2">
                  {placed.has(item.value) ? "✓ " : ""}
                  {item.row.count ?? ""}
                </span>
              </Combobox.Item>
            ))}
          </motion.div>
        </Combobox.Content>
      </Combobox.Positioner>
    </Portal>
  );
}

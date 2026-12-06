import { Combobox, createListCollection, useCombobox } from "@ark-ui/react/combobox";
import { Portal } from "@ark-ui/react/portal";
import { normalizeTag, type NormalizedTag } from "@mimimilli/shared";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../lib/cn";
import { useLatest } from "../lib/useLatest";
import { isComposingKey } from "./layer/keys";
import { layerContainer } from "./layer/layerDom";
import { layerPositioning } from "./layer/layerPositioning";
import { layerPanelClass } from "./layer/layerStyles";
import { useCloseOnAnchorScroll } from "./layer/useCloseOnAnchorScroll";
import { usePresenceLifetime } from "./layer/usePresenceLifetime";
import TextInput from "./TextInput";
import { useMotionVariants } from "./useMotionVariants";

export type TagComboboxOption =
  | { kind: "suggestion"; value: string }
  | { kind: "create"; value: string };

export interface GetTagComboboxOptionsParams {
  excludeTags?: readonly string[];
  limit?: number;
}

const DEFAULT_LIMIT = 8;
const NO_TAGS: readonly string[] = [];

interface TagIndexEntry {
  /** 候補の表記（前後の空白を除いたもの） */
  tag: string;
  normalized: NormalizedTag;
  /** 部分一致の照合に使う小文字 */
  lower: string;
}

/** 候補を、空・正規化できないもの・正規化後の重複（先に出た表記を残す）を除いて索引にする。入力のたびに作り直さない */
export function buildTagIndex(suggestions: readonly string[]): TagIndexEntry[] {
  const seen = new Set<NormalizedTag>();
  const index: TagIndexEntry[] = [];
  for (const suggestion of suggestions) {
    const tag = suggestion.trim();
    if (tag.length === 0) continue;
    const normalized = normalizeTag(tag);
    if (normalized === null || seen.has(normalized)) continue;
    seen.add(normalized);
    index.push({ tag, normalized, lower: normalized.toLowerCase() });
  }
  return index;
}

export function normalizedTagSet(tags: readonly string[]): Set<NormalizedTag> {
  const set = new Set<NormalizedTag>();
  for (const tag of tags) {
    const normalized = normalizeTag(tag);
    if (normalized !== null) set.add(normalized);
  }
  return set;
}

export function matchTagOptions(
  index: readonly TagIndexEntry[],
  excluded: ReadonlySet<NormalizedTag>,
  input: string,
  limit = DEFAULT_LIMIT,
): TagComboboxOption[] {
  const query = input.trim();
  if (query.length === 0) return [];

  const normalizedQuery = normalizeTag(query);
  if (normalizedQuery === null) return [];

  const lowerQuery = normalizedQuery.toLowerCase();
  const matched: TagComboboxOption[] = [];
  let hasExactMatch = excluded.has(normalizedQuery);

  for (const { tag, normalized, lower } of index) {
    if (normalized === normalizedQuery) hasExactMatch = true;
    if (excluded.has(normalized)) continue;
    if (!lower.includes(lowerQuery)) continue;
    if (matched.length < limit) matched.push({ kind: "suggestion", value: tag });
  }

  return hasExactMatch ? matched : [...matched, { kind: "create", value: query }];
}

export function getTagComboboxOptions(
  input: string,
  suggestions: readonly string[],
  { excludeTags = NO_TAGS, limit }: GetTagComboboxOptionsParams = {},
): TagComboboxOption[] {
  return matchTagOptions(buildTagIndex(suggestions), normalizedTagSet(excludeTags), input, limit);
}

export interface TagComboboxProps {
  suggestions: readonly string[];
  excludeTags?: readonly string[];
  disabled?: boolean;
  focusOnMount?: boolean;
  placeholder?: string;
  label?: string;
  /** px指定の固定幅、または親要素いっぱいに広げる "full"（狭幅レイアウト用） */
  width?: number | "full";
  /** 候補ごとの右端の注記（キーは候補のタグ）。disabled の候補は選べない */
  annotate?: (tag: string) => { note: string; disabled?: boolean } | null;
  /** 未一致の入力を候補末尾に添えるラベル。既定「新規作成」。呼び出し文脈によっては
   *  新規タグ作成ではなく単なる値指定のため誤解を招く（例: スマートフォルダー条件） */
  createLabel?: string;
  onSelect: (tag: string) => void;
  /** 候補が閉じている入力欄で Esc を押したとき（編集のキャンセル） */
  onCancel: () => void;
}

interface ListItem {
  value: string;
  label: string;
  kind: TagComboboxOption["kind"];
  note?: string;
  disabled?: boolean;
}

export default function TagCombobox({
  suggestions,
  excludeTags = NO_TAGS,
  disabled = false,
  focusOnMount = false,
  placeholder = "タグを追加",
  label = "追加するタグ",
  width = 220,
  annotate,
  createLabel = "新規作成",
  onSelect,
  onCancel,
}: TagComboboxProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState("");
  const [wantOpen, setWantOpen] = useState(false);

  // 候補の正規化と除外タグの集合は、入力のたびではなく候補・除外タグが変わったときだけ作る
  const index = useMemo(() => buildTagIndex(suggestions), [suggestions]);
  const excluded = useMemo(() => normalizedTagSet(excludeTags), [excludeTags]);

  const items = useMemo<ListItem[]>(
    () =>
      matchTagOptions(index, excluded, input).map((option) => {
        const annotation = option.kind === "suggestion" ? annotate?.(option.value) : null;
        return {
          value: `${option.kind}:${option.value}`,
          label: option.value,
          kind: option.kind,
          note: annotation?.note,
          disabled: annotation?.disabled,
        };
      }),
    [annotate, excluded, index, input],
  );
  const collection = useMemo(
    () => createListCollection({ items, isItemDisabled: (item) => item.disabled === true }),
    [items],
  );
  // 候補が0件のときは開いている扱いにしない（Esc を候補の閉じに使わず onCancel へ回すため）
  const open = wantOpen && items.length > 0;

  const combobox = useCombobox({
    collection,
    disabled,
    inputValue: input,
    value: [],
    open,
    inputBehavior: "autohighlight",
    selectionBehavior: "clear",
    allowCustomValue: true,
    openOnChange: true,
    positioning: layerPositioning({ sameWidth: true, placement: "bottom-start" }),
    onInputValueChange: (details) => setInput(details.inputValue),
    onOpenChange: (details) => setWantOpen(details.open),
    onSelect: (details) => {
      const item = items.find((candidate) => candidate.value === details.itemValue);
      setInput("");
      setWantOpen(false);
      if (item) onSelect(item.label);
    },
  });
  const { present, onExitComplete } = usePresenceLifetime(open);

  // 入力を残したまま戻って開き直したとき、zag は先頭を選ばないので、autohighlight と揃えて先頭を選ぶ
  const { highlightedValue, setHighlightValue } = combobox;
  const firstValue = items[0]?.value;
  useEffect(() => {
    if (open && !highlightedValue && firstValue) setHighlightValue(firstValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 開いた時点でだけ先頭を選ぶ
  }, [open]);

  useCloseOnAnchorScroll(
    open,
    () => inputRef.current,
    () => setWantOpen(false),
  );

  const latest = useLatest({ open, onCancel });
  // 自分の入力欄からの、IME 変換中のキーの握りつぶしと、候補が閉じているときの Esc を、
  // 親の層（Ark UI の document capture）より先に window の capture で受ける
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (!inputRef.current || event.target !== inputRef.current) return;
      if (isComposingKey(event)) {
        event.stopPropagation();
        return;
      }
      if (event.key !== "Escape" || latest.current.open) return;
      event.preventDefault();
      event.stopPropagation();
      latest.current.onCancel();
    };
    window.addEventListener("keydown", handle, true);
    return () => window.removeEventListener("keydown", handle, true);
  }, [latest]);

  const initialFocusDone = useRef(false);
  useEffect(() => {
    if (!focusOnMount || disabled || initialFocusDone.current) return;

    const frameId = requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input) return;
      initialFocusDone.current = true;
      input.focus({ preventScroll: true });
      // 一部はみ出した入力欄に打つとキャレット調整で祖先がスクロールし、リストが閉じるため先に収める
      input.scrollIntoView({ block: "nearest", inline: "nearest" });
    });

    return () => cancelAnimationFrame(frameId);
  }, [focusOnMount, disabled]);

  return (
    <div
      ref={rootRef}
      className={cn("relative", width === "full" && "w-full")}
      style={width === "full" ? undefined : { width }}
    >
      <Combobox.RootProvider value={combobox} present={present}>
        <Combobox.Control>
          <Combobox.Input asChild>
            <TextInput
              ref={inputRef}
              aria-label={label}
              placeholder={placeholder}
              font="jp"
              surface={1}
              onFocus={(event) => {
                if (input !== "" && event.relatedTarget) setWantOpen(true);
              }}
            />
          </Combobox.Input>
        </Combobox.Control>
        <AnimatePresence onExitComplete={onExitComplete}>
          {open && (
            <ListPopup
              key="list"
              items={items}
              createLabel={createLabel}
              container={layerContainer(rootRef.current)}
            />
          )}
        </AnimatePresence>
      </Combobox.RootProvider>
    </div>
  );
}

function ListPopup({
  items,
  createLabel,
  container,
}: {
  items: ListItem[];
  createLabel: string;
  container: HTMLElement | null;
}) {
  const isPresent = useIsPresent();
  const { layerScale } = useMotionVariants();
  const containerRef = useRef(container);
  return (
    <Portal container={containerRef}>
      <Combobox.Positioner>
        <Combobox.Content asChild>
          <motion.div {...layerScale()} inert={!isPresent} className={cn(layerPanelClass, "py-1")}>
            {items.map((item) => (
              <Combobox.Item
                key={item.value}
                item={item}
                title={item.label}
                className="flex min-h-7 w-full min-w-0 cursor-default items-center gap-2 px-2.5 text-left font-jp text-body text-ink-1 data-[highlighted]:bg-acc-soft data-[highlighted]:text-acc-ink data-[disabled]:cursor-not-allowed data-[disabled]:text-ink-4"
              >
                <Combobox.ItemText className="min-w-0 flex-1 truncate">
                  {item.label}
                </Combobox.ItemText>
                {item.note && (
                  <span className="shrink-0 font-mono text-mono text-ink-3">{item.note}</span>
                )}
                {item.kind === "create" && (
                  <span className="shrink-0 font-mono text-label uppercase tracking-wide text-ink-2">
                    {createLabel}
                  </span>
                )}
              </Combobox.Item>
            ))}
          </motion.div>
        </Combobox.Content>
      </Combobox.Positioner>
    </Portal>
  );
}

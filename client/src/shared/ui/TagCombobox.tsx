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
  excludeTags?: string[];
  limit?: number;
  canCreate?: (tag: string) => boolean;
}

const DEFAULT_LIMIT = 8;

export function getTagComboboxOptions(
  input: string,
  suggestions: string[],
  {
    excludeTags = [],
    limit = DEFAULT_LIMIT,
    canCreate = () => true,
  }: GetTagComboboxOptionsParams = {},
): TagComboboxOption[] {
  const query = input.trim();
  if (query.length === 0) return [];

  const normalizedQuery = normalizeTag(query);
  if (normalizedQuery === null) return [];

  const excluded = new Set(
    excludeTags.map(normalizeTag).filter((t): t is NonNullable<typeof t> => t !== null),
  );
  const seen = new Set<NormalizedTag>();
  const matchedSuggestions: TagComboboxOption[] = [];
  let hasExactMatch = excluded.has(normalizedQuery);

  for (const suggestion of suggestions) {
    const tag = suggestion.trim();
    if (tag.length === 0) continue;

    const normalized = normalizeTag(tag);
    if (normalized === null) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);

    if (normalized === normalizedQuery) hasExactMatch = true;
    if (excluded.has(normalized)) continue;
    if (!normalized.toLowerCase().includes(normalizedQuery.toLowerCase())) continue;

    if (matchedSuggestions.length < limit) {
      matchedSuggestions.push({ kind: "suggestion", value: tag });
    }
  }

  if (!hasExactMatch && canCreate(query)) {
    return [...matchedSuggestions, { kind: "create", value: query }];
  }

  return matchedSuggestions;
}

export interface TagComboboxProps {
  suggestions: string[];
  excludeTags?: string[];
  disabled?: boolean;
  focusOnMount?: boolean;
  placeholder?: string;
  label?: string;
  /** px指定の固定幅、または親要素いっぱいに広げる "full"（狭幅レイアウト用） */
  width?: number | "full";
  canCreate?: (tag: string) => boolean;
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
  excludeTags = [],
  disabled = false,
  focusOnMount = false,
  placeholder = "タグを追加",
  label = "追加するタグ",
  width = 220,
  canCreate,
  annotate,
  createLabel = "新規作成",
  onSelect,
  onCancel,
}: TagComboboxProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState("");
  const [wantOpen, setWantOpen] = useState(false);

  const items = useMemo<ListItem[]>(
    () =>
      getTagComboboxOptions(input, suggestions, { excludeTags, canCreate }).map((option) => {
        const annotation = option.kind === "suggestion" ? annotate?.(option.value) : null;
        return {
          value: `${option.kind}:${option.value}`,
          label: option.value,
          kind: option.kind,
          note: annotation?.note,
          disabled: annotation?.disabled,
        };
      }),
    [annotate, canCreate, excludeTags, input, suggestions],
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

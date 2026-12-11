import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createListCollection, Listbox } from "@ark-ui/react/listbox";
import { useSetAtom } from "jotai";
import { useIsPresent } from "motion/react";
import { openWorkPageAtom } from "../../../entities/work/model/navigationActions";
import { openPlaylistAtom } from "../../../entities/playlist/model/navigationActions";
import { useLibraryActions } from "../../../entities/library/model/libraryNavigationHooks";
import { useTagPrefixes } from "../../../entities/tag/useTagPrefixes";
import { tagPrefixTextColor } from "../../../entities/work/tagPrefixColor";
import { SHORTCUTS } from "../../../shared/lib/shortcuts";
import { cn } from "../../../shared/lib/cn";
import DialogLayer from "../../../shared/ui/dialog/DialogLayer";
import { I } from "../../../shared/ui/Icon";
import { isComposingKey } from "../../../shared/ui/layer/keys";
import TagText from "../../../shared/ui/TagText";
import { useToast } from "../../../shared/ui/useToast";
import { allRows, firstRow, type PaletteRow } from "../model/paletteCandidates";
import { usePaletteSearch } from "../model/usePaletteSearch";

const MOD = SHORTCUTS.openPalette.keys[0];

interface CommandPaletteProps {
  onClose: () => void;
}

/**
 * Ctrl+K のパレット（ADR-0049）。ビュー・タグ・作品へ移り、今の一覧を語で絞る。
 * 候補は口の結果がそろってから1度に出し直し、そろうまでの Enter は待って新しい先頭を開く。変換中のキーは何もしない。
 */
export default function CommandPalette({ onClose }: CommandPaletteProps) {
  const actions = useLibraryActions();
  const openWorkPage = useSetAtom(openWorkPageAtom);
  const openPlaylist = useSetAtom(openPlaylistAtom);
  const toast = useToast();
  const { tagPrefixes } = useTagPrefixes();
  const inputRef = useRef<HTMLInputElement>(null);

  const [text, setText] = useState("");
  const [composing, setComposing] = useState(false);
  const search = usePaletteSearch(text, composing);
  const { groups, error } = search.shown;
  const rows = useMemo(() => allRows(groups), [groups]);
  const collection = useMemo(() => createListCollection({ items: rows }), [rows]);

  const [highlighted, setHighlighted] = useState<string | null>(null);
  // 引く語が変わって差し替えたときは先頭へ戻す。同じ語のまま中身が新しくなったときは、選んでいる行を保つ（消えていれば先頭）
  useLayoutEffect(() => {
    setHighlighted(firstRow(groups)?.value ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 差し替えの印（version）だけで戻す
  }, [search.version]);
  useLayoutEffect(() => {
    setHighlighted((current) =>
      current !== null && rows.some((row) => row.value === current)
        ? current
        : (firstRow(groups)?.value ?? null),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 行が入れ替わったときだけ見る
  }, [rows]);
  const current = rows.find((row) => row.value === highlighted) ?? null;

  const run = (row: PaletteRow | null, ctrl: boolean) => {
    if (row === null) return;
    switch (row.kind) {
      case "view":
        if (ctrl) return;
        actions.openFolder(row.folderId);
        break;
      case "playlist":
        if (ctrl) return;
        openPlaylist(row.playlistId);
        break;
      case "tag":
        actions.clickTag(row.tag, { ctrlKey: ctrl, metaKey: false });
        break;
      case "under":
        if (ctrl) actions.placeTag({ kind: "under", path: row.path }, "all");
        else actions.openTagTerm({ kind: "under", path: row.path });
        break;
      case "work":
        if (ctrl) return;
        openWorkPage(row.workId);
        break;
      case "narrow": {
        if (ctrl || !row.enabled) return;
        const result = actions.narrowByKeyword(row.terms);
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        break;
      }
    }
    onClose();
  };

  // 出し直しの待ち中の Enter は、そろってから新しい先頭を開く。閉じたあと（退出中を含む）は開かない
  const pendingEnter = useRef<{ ctrl: boolean } | null>(null);
  const isPresent = useIsPresent();
  useEffect(() => {
    const pending = pendingEnter.current;
    if (pending === null || search.stale) return;
    pendingEnter.current = null;
    if (isPresent) run(firstRow(groups), pending.ctrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 差し替えが済んだときだけ
  }, [search.version, search.stale]);

  const colorOf = (tag: string) => tagPrefixTextColor(tag, tagPrefixes);
  const ctrlTarget = current?.kind === "tag" || current?.kind === "under" ? search.heldLabel : null;

  return (
    <DialogLayer
      label="検索"
      onClose={onClose}
      initialFocusEl={() => inputRef.current}
      contentClassName="mll-pal"
    >
      <Listbox.Root
        collection={collection}
        highlightedValue={highlighted}
        onHighlightChange={({ highlightedValue }) => {
          if (highlightedValue !== null) setHighlighted(highlightedValue);
        }}
        className="mll-pal__root"
      >
        <div className="mll-pal__q">
          <I.search size={15} />
          <Listbox.Input
            ref={inputRef}
            aria-label="検索"
            placeholder="ビュー・プレイリスト・タグ・作品を探す、語で一覧を絞る"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={(event) => {
              setComposing(false);
              setText(event.currentTarget.value);
            }}
            onKeyDownCapture={(event) => {
              if (isComposingKey(event) || event.key !== "Enter") return;
              event.preventDefault();
              const ctrl = event.ctrlKey || event.metaKey;
              if (search.stale) {
                pendingEnter.current = { ctrl };
                return;
              }
              run(current, ctrl);
            }}
          />
        </div>
        {error && (
          <p className="mll-pal__note" role="alert">
            候補を取得できませんでした
          </p>
        )}
        <Listbox.Content tabIndex={-1} className={cn("mll-pal__bd", search.stale && "is-stale")}>
          {groups.map((group) => (
            <Listbox.ItemGroup key={group.heading}>
              <Listbox.ItemGroupLabel className="mll-pal__h">
                {group.heading}
              </Listbox.ItemGroupLabel>
              {group.note && <p className="mll-pal__note">{group.note}</p>}
              {group.rows.map((row) => (
                <Listbox.Item
                  key={row.value}
                  item={row}
                  highlightOnHover
                  className="mll-pal__it"
                  data-disabled={(row.kind === "narrow" && !row.enabled) || undefined}
                  onClickCapture={(event) => {
                    event.preventDefault();
                    run(row, event.ctrlKey || event.metaKey);
                  }}
                >
                  <PaletteItem row={row} colorOf={colorOf} />
                </Listbox.Item>
              ))}
            </Listbox.ItemGroup>
          ))}
        </Listbox.Content>
        <div className="mll-pal__ft">
          <span>
            <kbd>↑↓</kbd>選ぶ
          </span>
          <span>
            <kbd>Enter</kbd>
            {current?.kind === "narrow" ? "絞る" : "開く"}
          </span>
          {ctrlTarget !== null && (
            <span>
              <kbd>{MOD} Enter</kbd>『{ctrlTarget}』に足す
            </span>
          )}
        </div>
      </Listbox.Root>
    </DialogLayer>
  );
}

function PaletteItem({
  row,
  colorOf,
}: {
  row: PaletteRow;
  colorOf: (tag: string) => string | undefined;
}) {
  switch (row.kind) {
    case "view":
      return (
        <>
          <I.folder size={14} />
          <span className="mll-pal__label">{row.label}</span>
        </>
      );
    case "playlist":
      return (
        <>
          <I.playlist size={14} />
          <span className="mll-pal__label">{row.name}</span>
          {row.hidden && (
            <span className="mll-pal__r">
              <span className="mll-pal__tag">非表示</span>
            </span>
          )}
        </>
      );
    case "tag":
      return (
        <>
          <I.tag size={14} />
          <span className="mll-pal__label">
            <TagText tag={row.tag} prefixColor={colorOf(row.tag)} />
          </span>
          <span className="mll-pal__r">{row.count}</span>
        </>
      );
    case "under":
      return (
        <>
          <I.tag size={14} />
          <span className="mll-pal__label">
            <TagText tag={`${row.path}/*`} prefixColor={colorOf(`${row.path}/`)} />
            <span className="mll-pal__dim">{row.path}/ で始まるタグすべて</span>
          </span>
          <span className="mll-pal__r">{row.count}</span>
        </>
      );
    case "work":
      return (
        <>
          <I.disc size={14} />
          <span className="mll-pal__label">{row.title}</span>
          {row.rjCode && <span className="mll-pal__r">{row.rjCode}</span>}
        </>
      );
    case "narrow":
      return (
        <>
          <I.funnel size={14} />
          <span className="mll-pal__label">『{row.text}』で絞る</span>
          <span className="mll-pal__r">
            <span className="mll-pal__dest">{row.destination}</span>
            {row.count !== null && `${row.count} 件`}
          </span>
        </>
      );
  }
}

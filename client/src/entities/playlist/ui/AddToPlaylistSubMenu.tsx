import { useEffect, useMemo, useRef, useState } from "react";
import { Menu, type UseMenuReturn } from "@ark-ui/react/menu";
import { useQuery } from "@tanstack/react-query";
import type { ItemRef, Playlist } from "@mimimilli/shared";
import { useLatest } from "../../../shared/lib/useLatest";
import { I } from "../../../shared/ui/Icon";
import { isComposingKey } from "../../../shared/ui/layer/keys";
import { MenuLayerItem } from "../../../shared/ui/menu/MenuLayerItem";
import { MotionSubMenu } from "../../../shared/ui/menu/MotionMenu";
import {
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../shared/ui/menu/menuStyles";
import { NO_AUTOFILL_PROPS } from "../../../shared/ui/noAutofill";
import {
  ADD_TARGETS_FILTER_MIN,
  addTargetCount,
  addTargets,
  filterAddTargets,
} from "../model/addTargets";
import { playlistsQueryOptions } from "../queryOptions";

interface AddToPlaylistSubMenuProps {
  /** 足すもの。メニューを開いた時点の対象 */
  refs: readonly ItemRef[];
  onAdd: (playlist: Playlist, refs: readonly ItemRef[]) => void;
  /** 「新しいプレイリスト…」。名前を聞く層は呼び出し側が持つ */
  onNewPlaylist: (refs: readonly ItemRef[]) => void;
}

/** 親のメニューの「プレイリストに追加 ▸」。ピン留め → していないもの（最近足した順）→ 新しいプレイリスト…（ADR-0053） */
export function AddToPlaylistSubMenu(props: AddToPlaylistSubMenuProps) {
  return (
    <MotionSubMenu label="プレイリストに追加" popupClassName="w-[240px]">
      <Menu.Context>{(api) => <PlaylistChoices api={api} {...props} />}</Menu.Context>
    </MotionSubMenu>
  );
}

const valueOf = (playlist: Playlist) => `playlist:${playlist.id}`;

function PlaylistChoices({
  api,
  refs,
  onAdd,
  onNewPlaylist,
}: AddToPlaylistSubMenuProps & { api: UseMenuReturn["api"] }) {
  const { data } = useQuery(playlistsQueryOptions);
  const all = useMemo(() => addTargets(data ?? []), [data]);
  const showFilter = addTargetCount(all) >= ADD_TARGETS_FILTER_MIN;
  const [query, setQuery] = useState("");
  const [filterFocused, setFilterFocused] = useState(false);
  const targets = useMemo(() => filterAddTargets(all, query), [all, query]);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const first = targets.pinned[0] ?? targets.others[0] ?? null;
  const firstValue = first ? valueOf(first) : null;
  const none = showFilter && first === null;

  useEffect(() => {
    if (!showFilter) return;
    // 開く動作のあとに Ark UI がフォーカスを動かすので、そのあとで置く
    const frame = requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [showFilter]);

  // 欄にフォーカスがある間は、打つたびに先頭をハイライトする。Enter はハイライト中の行へ効く
  const latest = useLatest({ api });
  useEffect(() => {
    if (filterFocused && firstValue !== null) latest.current.api.setHighlightedValue(firstValue);
  }, [filterFocused, firstValue, latest]);

  const choose = () => {
    const value = api.highlightedValue ?? firstValue;
    const items = [...(listRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    (items.find((el) => el.getAttribute("data-value") === value) ?? items[0])?.click();
  };

  const item = (playlist: Playlist) => (
    <Menu.Item
      key={playlist.id}
      value={valueOf(playlist)}
      valueText={playlist.name}
      onSelect={() => onAdd(playlist, refs)}
      className={menuItemClass()}
    >
      <span className={MENU_LABEL_CLASS} title={playlist.name}>
        {playlist.name}
      </span>
    </Menu.Item>
  );

  return (
    <>
      {showFilter && (
        <div className="relative px-0 pb-1">
          <I.search
            size={13}
            className="pointer-events-none absolute top-[7px] left-2 text-ink-3"
          />
          <input
            ref={inputRef}
            type="text"
            role="searchbox"
            aria-label="プレイリストを探す"
            placeholder="プレイリストを探す"
            value={query}
            {...NO_AUTOFILL_PROPS}
            onChange={(event) => setQuery(event.target.value)}
            onFocus={() => setFilterFocused(true)}
            onBlur={() => setFilterFocused(false)}
            onKeyDown={(event) => {
              if (isComposingKey(event)) return;
              if (event.key === "Escape") return;
              // メニューの矢印・Space・Home・End に渡さない
              event.stopPropagation();
              if (event.key === "Enter") {
                event.preventDefault();
                choose();
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                inputRef.current?.closest<HTMLElement>('[role="menu"]')?.focus({
                  preventScroll: true,
                });
              }
            }}
            className="h-7 w-full rounded-[4px] border border-line bg-paper-1 pr-2 pl-[26px] font-jp text-body text-ink-0 outline-none placeholder:text-ink-4 focus-visible:border-line-strong"
          />
        </div>
      )}
      <div ref={listRef} className="grid max-h-[278px] grid-cols-[minmax(0,1fr)] overflow-y-auto">
        {targets.pinned.map(item)}
        {targets.pinned.length > 0 && targets.others.length > 0 && (
          <hr className={MENU_SEPARATOR_CLASS} />
        )}
        {targets.others.map(item)}
        {none && (
          <p className="m-0 flex h-7 items-center px-2 font-jp text-body text-ink-2">
            見つかりません
          </p>
        )}
      </div>
      {addTargetCount(all) > 0 && <hr className={MENU_SEPARATOR_CLASS} />}
      <MenuLayerItem
        value="new-playlist"
        valueText="新しいプレイリスト"
        onSelect={() => onNewPlaylist(refs)}
        className={menuItemClass()}
      >
        <span className={MENU_LABEL_CLASS}>新しいプレイリスト…</span>
      </MenuLayerItem>
    </>
  );
}

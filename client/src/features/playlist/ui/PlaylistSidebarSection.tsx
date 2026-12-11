import { Fragment, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { Menu } from "@ark-ui/react/menu";
import type { Playlist } from "@mimimilli/shared";
import {
  openPlaylistAtom,
  playlistPageIdAtom,
} from "../../../entities/playlist/model/navigationActions";
import { refDragOf } from "../../../entities/playlist/model/dragRefs";
import { useAddToPlaylist } from "../../../entities/playlist/model/useAddToPlaylist";
import { useDragRefs } from "../../../entities/playlist/model/useDragRefs";
import { groupPlaylists, placeInSlots } from "../../../entities/playlist/model/sidebarGroups";
import { playlistsQueryOptions } from "../../../entities/playlist/queryOptions";
import { cn } from "../../../shared/lib/cn";
import Button from "../../../shared/ui/Button";
import { I } from "../../../shared/ui/Icon";
import IconButton from "../../../shared/ui/IconButton";
import { MenuLayerItem } from "../../../shared/ui/menu/MenuLayerItem";
import {
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../shared/ui/menu/menuStyles";
import { useToast } from "../../../shared/ui/useToast";
import { MOBILE_MEDIA_QUERY, useMediaQuery } from "../../../shared/ui/useMediaQuery";
import { reorderIds } from "../../../shared/ui/sidebar/model/reorder";
import SidebarEditRow from "../../../shared/ui/sidebar/SidebarEditRow";
import SidebarNameInput from "../../../shared/ui/sidebar/SidebarNameInput";
import SidebarRowContextMenu from "../../../shared/ui/sidebar/SidebarRowContextMenu";
import SidebarSection from "../../../shared/ui/sidebar/SidebarSection";
import { useSidebarReorder } from "../../../shared/ui/sidebar/useSidebarReorder";
import { usePlaylistEditor } from "../model/usePlaylistEditor";
import { usePlaylistPlayback } from "../model/usePlaylistPlayback";
import { acceptsOnRow, usePlaylistRowDrop } from "../model/usePlaylistRowDrop";
import HiddenPlaylistsPopover from "./HiddenPlaylistsPopover";
import PlaylistRowPlayItems from "./PlaylistRowPlayItems";
import PlaylistRowItem from "./PlaylistRowItem";

export const PLAYLIST_DRAG_TYPE = "playlist";

/** サイドバーの「プレイリスト」の節。ピン留め → 区切り線 → していないもの → 「非表示」の行（ADR-0053） */
export default function PlaylistSidebarSection() {
  const query = useQuery(playlistsQueryOptions);
  const editor = usePlaylistEditor();
  const playback = usePlaylistPlayback();
  const openPlaylist = useSetAtom(openPlaylistAtom);
  const currentId = useAtomValue(playlistPageIdAtom);
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  const hiddenTriggerId = useId();
  const { add } = useAddToPlaylist();
  const refsOf = useDragRefs();
  const toast = useToast();

  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [hiddenOpen, setHiddenOpen] = useState(false);

  const playlists = query.data ?? [];
  const groups = groupPlaylists(playlists);
  const visibleCount = groups.pinned.length + groups.others.length;
  const current = playlists.find((playlist) => playlist.id === currentId) ?? null;
  const hiddenOpenNow = hiddenOpen && groups.hidden.length > 0;
  const dragging = usePlaylistRowDrop(!editing && !isMobile, (playlistId, drag) => {
    const target = playlists.find((playlist) => playlist.id === playlistId);
    if (!target || target.hidden) return;
    const refs = refsOf(drag);
    if (refs.length === 0) toast.error("追加できる項目がありません");
    else void add(target, refs);
  });
  const rowDrag = (playlist: Playlist) =>
    dragging === null ? null : acceptsOnRow(dragging, playlist.id) ? "drop" : "dim";

  const { saving: reordering } = useSidebarReorder({
    enabled: editing,
    dragType: PLAYLIST_DRAG_TYPE,
    computeOrder: (sourceId, targetId, operation) => {
      const group = [groups.pinned, groups.others].find((rows) =>
        rows.some((row) => row.id === sourceId),
      );
      if (!group) return null;
      const groupIds = group.map((row) => row.id);
      const next = reorderIds(groupIds, sourceId, targetId, operation);
      if (!next) return null;
      const allIds = [...playlists].sort((a, b) => a.position - b.position).map((row) => row.id);
      return placeInSlots(allIds, groupIds, next);
    },
    reorder: editor.reorder,
    onDragStart: () => setHiddenOpen(false),
  });

  const startEditing = () => {
    setHiddenOpen(false);
    setCreating(false);
    setEditing(true);
  };
  const finishEditing = () => {
    setRenamingId(null);
    setEditing(false);
  };

  const renaming = (playlist: Playlist) => ({
    onCommit: (name: string) => {
      setRenamingId(null);
      if (name !== playlist.name) void editor.rename(playlist, name);
    },
    onCancel: () => setRenamingId(null),
  });

  const renderRow = (playlist: Playlist, group: "pinned" | "others") => {
    if (editing) {
      return (
        <SidebarEditRow
          key={playlist.id}
          id={playlist.id}
          name={playlist.name}
          icon="playlist"
          dragType={PLAYLIST_DRAG_TYPE}
          group={group}
          mark={
            playlist.pinned && (
              <span className="pin" aria-label="ピン留め">
                <I.pin size={12} />
              </span>
            )
          }
          canRemove
          editLabel="名前を変更"
          editAriaLabel={`「${playlist.name}」の名前を変更`}
          draggableEnabled={!isMobile}
          dragLocked={reordering}
          renaming={renamingId === playlist.id ? renaming(playlist) : null}
          onEdit={() => setRenamingId(playlist.id)}
          onRemove={() => void editor.remove(playlist)}
        />
      );
    }
    if (renamingId === playlist.id) {
      const handlers = renaming(playlist);
      return (
        <div key={playlist.id} className="mll-sbrow is-input">
          <I.playlist size={15} />
          <SidebarNameInput
            initial={playlist.name}
            label={`「${playlist.name}」の名前`}
            onCommit={handlers.onCommit}
            onCancel={handlers.onCancel}
          />
        </div>
      );
    }
    return (
      <PlaylistRowItem
        key={playlist.id}
        id={playlist.id}
        name={playlist.name}
        pinned={playlist.pinned}
        active={playlist.id === currentId}
        drag={rowDrag(playlist)}
        onSelect={() => {
          setHiddenOpen(false);
          openPlaylist(playlist.id);
        }}
      />
    );
  };

  const hiddenRowOn = current?.hidden === true;

  return (
    <SidebarRowContextMenu
      rowIds={[...groups.pinned, ...groups.others].map((playlist) => playlist.id)}
      activeId={currentId}
      enabled={!editing && !isMobile && renamingId === null}
      onBeforeOpen={() => setHiddenOpen(false)}
      label={(id) => `「${playlists.find((playlist) => playlist.id === id)?.name ?? ""}」`}
      items={(id) => {
        const playlist = playlists.find((candidate) => candidate.id === id);
        if (!playlist) return null;
        return (
          <>
            <PlaylistRowPlayItems playlist={playlist} playback={playback} />
            <Menu.Separator className={MENU_SEPARATOR_CLASS} />
            <Menu.Item
              value="pin"
              valueText="ピン留め"
              onSelect={() => void editor.setPinned(playlist, !playlist.pinned)}
              className={menuItemClass()}
            >
              <span className={MENU_LABEL_CLASS}>
                {playlist.pinned ? "ピン留めを外す" : "ピン留め"}
              </span>
            </Menu.Item>
            <MenuLayerItem
              value="rename"
              valueText="名前を変更"
              onSelect={() => setRenamingId(playlist.id)}
              className={menuItemClass()}
            >
              <span className={MENU_LABEL_CLASS}>名前を変更</span>
            </MenuLayerItem>
            <Menu.Item
              value="hide"
              valueText="非表示にする"
              onSelect={() => void editor.setHidden(playlist, true)}
              className={menuItemClass()}
            >
              <span className={MENU_LABEL_CLASS}>非表示にする</span>
            </Menu.Item>
            <Menu.Separator className={MENU_SEPARATOR_CLASS} />
            <Menu.Item
              value="remove"
              valueText="削除"
              onSelect={() => void editor.remove(playlist)}
              className={menuItemClass({ danger: true })}
            >
              <span className={MENU_LABEL_CLASS}>削除</span>
            </Menu.Item>
          </>
        );
      }}
    >
      <SidebarSection
        sectionId="playlists"
        opensOnDrag={(data) => refDragOf(data) !== null}
        title="プレイリスト"
        editing={editing}
        onDone={finishEditing}
        actions={
          <>
            <IconButton
              icon={I.add}
              label="プレイリストを作る"
              tooltip="追加"
              size="xs"
              tone="muted"
              onClick={() => {
                setHiddenOpen(false);
                setCreating(true);
              }}
            />
            <IconButton
              icon={I.edit}
              label="編集"
              size="xs"
              tone="muted"
              disabled={visibleCount === 0}
              disabledReason="編集できるプレイリストがありません"
              onClick={startEditing}
            />
          </>
        }
      >
        {groups.pinned.map((playlist) => renderRow(playlist, "pinned"))}
        {groups.pinned.length > 0 && groups.others.length > 0 && (
          <hr className="mll-sidebar__div" />
        )}
        {groups.others.map((playlist) => renderRow(playlist, "others"))}
        {creating && !editing && (
          <div className="mll-sbrow is-input">
            <I.playlist size={15} />
            <SidebarNameInput
              placeholder="名前"
              label="新しいプレイリストの名前"
              onCommit={(name) => {
                setCreating(false);
                void editor.create(name);
              }}
              onCancel={() => setCreating(false)}
            />
          </div>
        )}
        {!editing && groups.hidden.length > 0 && (
          <Fragment>
            <button
              type="button"
              id={hiddenTriggerId}
              className={cn(
                "mll-sbrow is-hidden-row",
                dragging !== null && "is-work-dim",
                hiddenRowOn && "is-on",
                hiddenOpenNow && "is-open",
              )}
              aria-expanded={hiddenOpenNow}
              aria-current={hiddenRowOn ? "true" : undefined}
              onClick={() => setHiddenOpen((open) => !open)}
            >
              <I.eyeOff size={15} />
              <span className="nm">非表示</span>
              <span className="ct">{groups.hidden.length}</span>
            </button>
            <HiddenPlaylistsPopover
              open={hiddenOpenNow}
              triggerId={hiddenTriggerId}
              playlists={groups.hidden}
              onClose={() => setHiddenOpen(false)}
              onOpenPlaylist={(playlist) => openPlaylist(playlist.id)}
              onShow={(playlist) => void editor.setHidden(playlist, false)}
            />
          </Fragment>
        )}
        {query.isError && (
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> はフォーム計算結果向けの意味を持つため、読み込み失敗通知には role="status" を使う
          <div className="mll-sidebar__error" role="status" aria-live="polite">
            <span>一覧の取得に失敗しました</span>
            <Button variant="ghost" icon={I.refresh} onClick={() => void query.refetch()}>
              再試行
            </Button>
          </div>
        )}
      </SidebarSection>
    </SidebarRowContextMenu>
  );
}

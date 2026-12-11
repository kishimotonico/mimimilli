import { Menu } from "@ark-ui/react/menu";
import type { Playlist } from "@mimimilli/shared";
import { I } from "../../../shared/ui/Icon";
import IconButton from "../../../shared/ui/IconButton";
import SplitButton from "../../../shared/ui/SplitButton";
import { MenuLayerItem } from "../../../shared/ui/menu/MenuLayerItem";
import { EnqueueMenuItems } from "../../../shared/ui/menu/EnqueueMenuItems";
import {
  MenuPopup,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../../shared/ui/menu/MotionMenu";
import {
  MENU_COUNT_CLASS,
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../shared/ui/menu/menuStyles";
import type { EnqueueAt } from "../model/usePlaylistPlayback";
import type { PlaylistEditor } from "../model/usePlaylistEditor";

interface PlaylistHeaderActionsProps {
  playlist: Playlist;
  editor: PlaylistEditor;
  /** 再生できる項目があるか。無ければ再生とシャッフル再生は無効 */
  canPlay: boolean;
  onPlay: () => void;
  onShuffle: () => void;
  onEnqueue: (at: EnqueueAt) => void;
  onRename: () => void;
  /** 再生できない項目の数。0 なら「再生できない項目を外す」は無効 */
  unplayableCount: number;
  onRemoveUnplayable: () => void;
}

/** 見出しの操作。「再生」のスプリットボタン・シャッフル再生・… */
export default function PlaylistHeaderActions({
  playlist,
  editor,
  canPlay,
  onPlay,
  onShuffle,
  onEnqueue,
  onRename,
  unplayableCount,
  onRemoveUnplayable,
}: PlaylistHeaderActionsProps) {
  const menu = useMotionMenu({ positioning: { placement: "bottom-end" } });
  return (
    <div className="mt-2 flex items-center gap-2">
      <SplitButton
        size="sm"
        placement="belowEnd"
        disabled={!canPlay}
        onClick={onPlay}
        menu={<EnqueueMenuItems onEnqueue={onEnqueue} />}
        menuLabel="再生メニュー"
      >
        <I.play size={11} />
        再生
      </SplitButton>
      <button
        type="button"
        disabled={!canPlay}
        onClick={onShuffle}
        className="flex h-[26px] items-center gap-1.5 rounded-full border border-line bg-paper-1 pr-3 pl-2.5 font-sans text-[11px] font-medium text-ink-1 hover:bg-paper-2 hover:text-ink-0 disabled:cursor-not-allowed disabled:bg-paper-1 disabled:text-ink-4"
      >
        <I.shuffle size={14} />
        シャッフル再生
      </button>
      <MotionMenuRoot handle={menu}>
        <MotionMenuTrigger>
          <IconButton
            icon={I.more}
            label="その他"
            size="sm"
            active={menu.open}
            className="rounded-full"
          />
        </MotionMenuTrigger>
        <MenuPopup aria-label="プレイリストの操作">
          <MenuLayerItem
            value="rename"
            valueText="名前を変更"
            onSelect={onRename}
            className={menuItemClass()}
          >
            <span className={MENU_LABEL_CLASS}>名前を変更</span>
          </MenuLayerItem>
          {!playlist.hidden && (
            <>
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
              <Menu.Item
                value="hide"
                valueText="非表示にする"
                onSelect={() => void editor.setHidden(playlist, true)}
                className={menuItemClass()}
              >
                <span className={MENU_LABEL_CLASS}>非表示にする</span>
              </Menu.Item>
            </>
          )}
          <Menu.Item
            value="remove-unplayable"
            valueText="再生できない項目を外す"
            disabled={unplayableCount === 0}
            onSelect={onRemoveUnplayable}
            className={menuItemClass()}
          >
            <span className={MENU_LABEL_CLASS}>再生できない項目を外す</span>
            <span className={MENU_COUNT_CLASS}>{unplayableCount}件</span>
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
        </MenuPopup>
      </MotionMenuRoot>
    </div>
  );
}

import { Menu } from "@ark-ui/react/menu";
import type { PlaylistItemView } from "@mimimilli/shared";
import { isPlayableItem } from "../../../entities/playlist/model/playlistItems";
import { EnqueueMenuItems } from "../../../shared/ui/menu/EnqueueMenuItems";
import { MotionSubMenu } from "../../../shared/ui/menu/MotionMenu";
import {
  MENU_COUNT_CLASS,
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../shared/ui/menu/menuStyles";
import type { EnqueueAt } from "../model/usePlaylistPlayback";

interface PlaylistItemMenuItemsProps {
  /** 操作の対象の項目。行が選択の中なら選択全体、外ならその行だけ */
  targets: readonly PlaylistItemView[];
  /** メニューを開いた行 */
  item: PlaylistItemView;
  onPlayFrom: (item: PlaylistItemView) => void;
  onEnqueue: (items: readonly PlaylistItemView[], at: EnqueueAt) => void;
  onOpenWorkPage: (workId: string) => void;
  onRemove: (items: readonly PlaylistItemView[]) => void;
}

/** 行の … と右クリックのメニューの中身。複数の項目を対象にするときは、キューへ足す操作と外す操作だけ出す */
export default function PlaylistItemMenuItems({
  targets,
  item,
  onPlayFrom,
  onEnqueue,
  onOpenWorkPage,
  onRemove,
}: PlaylistItemMenuItemsProps) {
  const playable = isPlayableItem(item);
  const enqueue = (
    <MotionSubMenu label="キューに追加" disabled={!targets.some(isPlayableItem)}>
      <EnqueueMenuItems onEnqueue={(at) => onEnqueue(targets, at)} />
    </MotionSubMenu>
  );
  const remove = (
    <>
      <Menu.Separator className={MENU_SEPARATOR_CLASS} />
      <Menu.Item
        value="remove"
        valueText="プレイリストから外す"
        onSelect={() => onRemove(targets)}
        className={menuItemClass({ danger: true })}
      >
        <span className={MENU_LABEL_CLASS}>プレイリストから外す</span>
        {targets.length > 1 && <span className={MENU_COUNT_CLASS}>{targets.length}件</span>}
      </Menu.Item>
    </>
  );
  if (targets.length > 1) {
    return (
      <>
        {enqueue}
        {remove}
      </>
    );
  }
  return (
    <>
      <Menu.Item
        value="play-from"
        valueText="ここから再生"
        disabled={!playable}
        onSelect={() => onPlayFrom(item)}
        className={menuItemClass()}
      >
        <span className={MENU_LABEL_CLASS}>ここから再生</span>
      </Menu.Item>
      {enqueue}
      <Menu.Item
        value="open-work"
        valueText="作品ページを開く"
        disabled={item.state === "unknown_work"}
        onSelect={() => onOpenWorkPage(item.ref.workId)}
        className={menuItemClass()}
      >
        <span className={MENU_LABEL_CLASS}>作品ページを開く</span>
      </Menu.Item>
      {remove}
    </>
  );
}

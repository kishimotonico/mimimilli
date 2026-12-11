import { Menu } from "@ark-ui/react/menu";
import type { Playlist } from "@mimimilli/shared";
import { EnqueueMenuItems } from "../../../shared/ui/menu/EnqueueMenuItems";
import { MotionSubMenu } from "../../../shared/ui/menu/MotionMenu";
import { MENU_LABEL_CLASS, menuItemClass } from "../../../shared/ui/menu/menuStyles";
import type { PlaylistPlayback } from "../model/usePlaylistPlayback";

/** サイドバーの行の右クリックの「再生」「キューに追加 ▸」。項目は実行時に取り直し、再生できるものが無ければ知らせる */
export default function PlaylistRowPlayItems({
  playlist,
  playback,
}: {
  playlist: Playlist;
  playback: PlaylistPlayback;
}) {
  return (
    <>
      <Menu.Item
        value="play"
        valueText="再生"
        onSelect={() => void playback.playPlaylist(playlist.id)}
        className={menuItemClass()}
      >
        <span className={MENU_LABEL_CLASS}>再生</span>
      </Menu.Item>
      <MotionSubMenu label="キューに追加">
        <EnqueueMenuItems onEnqueue={(at) => void playback.enqueuePlaylist(playlist.id, at)} />
      </MotionSubMenu>
    </>
  );
}

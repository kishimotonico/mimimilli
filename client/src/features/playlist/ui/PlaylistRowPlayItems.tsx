import { useQuery } from "@tanstack/react-query";
import { Menu } from "@ark-ui/react/menu";
import type { Playlist } from "@mimimilli/shared";
import { playableItems } from "../../../entities/playlist/model/playlistItems";
import { playlistDetailQueryOptions } from "../../../entities/playlist/queryOptions";
import { EnqueueMenuItems } from "../../../shared/ui/menu/EnqueueMenuItems";
import { MotionSubMenu } from "../../../shared/ui/menu/MotionMenu";
import { MENU_LABEL_CLASS, menuItemClass } from "../../../shared/ui/menu/menuStyles";
import type { PlaylistPlayback } from "../model/usePlaylistPlayback";

/** サイドバーの行の右クリックの「再生」「キューに追加 ▸」。再生できる項目が無いプレイリストでは無効 */
export default function PlaylistRowPlayItems({
  playlist,
  playback,
}: {
  playlist: Playlist;
  playback: PlaylistPlayback;
}) {
  const { data } = useQuery(playlistDetailQueryOptions(playlist.id));
  const none = data !== undefined && playableItems(data.items).length === 0;
  return (
    <>
      <Menu.Item
        value="play"
        valueText="再生"
        disabled={none}
        onSelect={() => void playback.playPlaylist(playlist.id)}
        className={menuItemClass()}
      >
        <span className={MENU_LABEL_CLASS}>再生</span>
      </Menu.Item>
      <MotionSubMenu label="キューに追加" disabled={none}>
        <EnqueueMenuItems onEnqueue={(at) => void playback.enqueuePlaylist(playlist.id, at)} />
      </MotionSubMenu>
    </>
  );
}

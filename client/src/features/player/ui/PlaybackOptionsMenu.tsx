// ポップアップの「再生オプション」メニュー。A-B リピートと左右の入れ替えをまとめる。

import { Menu } from "@ark-ui/react/menu";
import { cn } from "../../../shared/lib/cn";
import { formatTime } from "../../../shared/lib/format";
import { I } from "../../../shared/ui/Icon";
import {
  MenuPopup,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../../shared/ui/menu/MotionMenu";
import { MenuCheckColumn } from "../../../shared/ui/menu/MenuCheckColumn";
import {
  MENU_CHECK_COLUMN_CLASS,
  MENU_COUNT_CLASS,
  MENU_HEADING_CLASS,
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../shared/ui/menu/menuStyles";
import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import { usePlaybackProgress } from "../model/usePlaybackProgress";
import type { PlayerState } from "../model/usePlayerState";
import { PLAYER_CONTROL_TEXT } from "./playerControlText";

interface PlaybackOptionsMenuProps {
  abRepeat: PlayerState["abRepeat"];
  channelSwap: boolean;
  onSetABPoint: (point: "a" | "b") => void;
  onClearABRepeat: () => void;
  onSetChannelSwap: (enabled: boolean) => void;
}

function PointCheck({ set }: { set: boolean }) {
  return (
    <span aria-hidden="true" className={MENU_CHECK_COLUMN_CLASS}>
      {set && <I.check size={12} />}
    </span>
  );
}

function CurrentTime() {
  const { currentTime } = usePlaybackProgress();
  return <>{formatTime(currentTime) ?? "0:00"}</>;
}

export default function PlaybackOptionsMenu({
  abRepeat,
  channelSwap,
  onSetABPoint,
  onClearABRepeat,
  onSetChannelSwap,
}: PlaybackOptionsMenuProps) {
  const menu = useMotionMenu({
    positioning: { placement: "top-start" },
    closeOnParentExit: true,
  });
  const { text } = PLAYER_CONTROL_TEXT.playbackOptions;
  const hasPoint = abRepeat.a !== null || abRepeat.b !== null;

  return (
    <MotionMenuRoot handle={menu}>
      <MotionMenuTrigger>
        <WithTooltip content={text}>
          <button
            type="button"
            className={cn("mle-popup__tbtn", (hasPoint || channelSwap) && "is-on")}
            aria-label={text}
            data-player-control
          >
            <I.sliders size={16} />
          </button>
        </WithTooltip>
      </MotionMenuTrigger>
      <MenuPopup aria-label={text}>
        <Menu.ItemGroup>
          <Menu.ItemGroupLabel className={MENU_HEADING_CLASS}>A-B リピート</Menu.ItemGroupLabel>
          <Menu.Item
            value="ab-a"
            valueText="A を設定"
            closeOnSelect={false}
            onSelect={() => onSetABPoint("a")}
            className={menuItemClass()}
          >
            <PointCheck set={abRepeat.a !== null} />
            <span className={MENU_LABEL_CLASS}>A を設定</span>
            <span className={MENU_COUNT_CLASS}>
              {abRepeat.a !== null ? formatTime(abRepeat.a) : <CurrentTime />}
            </span>
          </Menu.Item>
          <Menu.Item
            value="ab-b"
            valueText="B を設定"
            closeOnSelect={false}
            onSelect={() => onSetABPoint("b")}
            className={menuItemClass()}
          >
            <PointCheck set={abRepeat.b !== null} />
            <span className={MENU_LABEL_CLASS}>B を設定</span>
            {abRepeat.b !== null && (
              <span className={MENU_COUNT_CLASS}>{formatTime(abRepeat.b)}</span>
            )}
          </Menu.Item>
          <Menu.Item
            value="ab-clear"
            valueText="解除"
            disabled={!hasPoint}
            onSelect={onClearABRepeat}
            className={menuItemClass()}
          >
            <PointCheck set={false} />
            <span className={MENU_LABEL_CLASS}>解除</span>
          </Menu.Item>
        </Menu.ItemGroup>
        <Menu.Separator className={MENU_SEPARATOR_CLASS} />
        <Menu.CheckboxItem
          value="channel-swap"
          valueText="左右を入れ替え"
          checked={channelSwap}
          onCheckedChange={onSetChannelSwap}
          className={menuItemClass()}
        >
          <MenuCheckColumn />
          <span className={MENU_LABEL_CLASS}>左右を入れ替え</span>
        </Menu.CheckboxItem>
      </MenuPopup>
    </MotionMenuRoot>
  );
}

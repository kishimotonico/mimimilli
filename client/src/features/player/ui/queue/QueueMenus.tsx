import { Menu } from "@ark-ui/react/menu";
import { I } from "../../../../shared/ui/Icon";
import { MenuLayerItem } from "../../../../shared/ui/menu/MenuLayerItem";
import {
  MenuPopup,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../../../shared/ui/menu/MotionMenu";
import {
  MENU_COUNT_CLASS,
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../../shared/ui/menu/menuStyles";
import WithTooltip from "../../../../shared/ui/tooltip/WithTooltip";

const MORE_TEXT = "その他の操作";

function MoreTrigger({ size }: { size: number }) {
  return (
    <MotionMenuTrigger>
      <WithTooltip content={MORE_TEXT}>
        <button
          type="button"
          tabIndex={-1}
          aria-label={MORE_TEXT}
          className="mle-queue__icon-button mle-queue__more"
        >
          <I.more size={size} />
        </button>
      </WithTooltip>
    </MotionMenuTrigger>
  );
}

interface QueueHeadMenuProps {
  /** トラックが無いキューでは「プレイリストとして保存…」は無効 */
  canSave: boolean;
  onSave: () => void;
  canRestore: boolean;
  afterCount: number;
  unplayableCount: number;
  onRestore: () => void;
  onRemoveAfter: () => void;
  onRemoveUnplayable: () => void;
}

/** 一覧の上の … */
export function QueueHeadMenu({
  canSave,
  onSave,
  canRestore,
  afterCount,
  unplayableCount,
  onRestore,
  onRemoveAfter,
  onRemoveUnplayable,
}: QueueHeadMenuProps) {
  const menu = useMotionMenu({ positioning: { placement: "bottom-end" } });
  return (
    <MotionMenuRoot handle={menu}>
      <MotionMenuTrigger>
        <WithTooltip content={MORE_TEXT}>
          <button type="button" aria-label={MORE_TEXT} className="mle-queue__icon-button">
            <I.more size={16} />
          </button>
        </WithTooltip>
      </MotionMenuTrigger>
      <MenuPopup aria-label={MORE_TEXT}>
        <Menu.Item
          value="restore"
          valueText="前のキューに戻す"
          disabled={!canRestore}
          onSelect={onRestore}
          className={menuItemClass()}
        >
          <span className={MENU_LABEL_CLASS}>前のキューに戻す</span>
        </Menu.Item>
        <Menu.Separator className={MENU_SEPARATOR_CLASS} />
        <Menu.Item
          value="remove-after"
          valueText="この後を外す"
          disabled={afterCount === 0}
          onSelect={onRemoveAfter}
          className={menuItemClass()}
        >
          <span className={MENU_LABEL_CLASS}>この後を外す</span>
          {afterCount > 0 && <span className={MENU_COUNT_CLASS}>{afterCount}</span>}
        </Menu.Item>
        <Menu.Item
          value="remove-unplayable"
          valueText="再生できない項目を外す"
          disabled={unplayableCount === 0}
          onSelect={onRemoveUnplayable}
          className={menuItemClass()}
        >
          <span className={MENU_LABEL_CLASS}>再生できない項目を外す</span>
          {unplayableCount > 0 && <span className={MENU_COUNT_CLASS}>{unplayableCount}</span>}
        </Menu.Item>
        <Menu.Separator className={MENU_SEPARATOR_CLASS} />
        <MenuLayerItem
          value="save-as-playlist"
          valueText="プレイリストとして保存"
          disabled={!canSave}
          onSelect={onSave}
          className={menuItemClass()}
        >
          <span className={MENU_LABEL_CLASS}>プレイリストとして保存…</span>
        </MenuLayerItem>
      </MenuPopup>
    </MotionMenuRoot>
  );
}

interface QueueRowMenuProps {
  canPlayNext: boolean;
  /** 作品のトラックの行だけ。null はファイル */
  onOpenWorkPage: (() => void) | null;
  workPageDisabled: boolean;
  onPlayNext: () => void;
  onRemove: () => void;
}

/** 行の … */
export function QueueRowMenu({
  canPlayNext,
  onOpenWorkPage,
  workPageDisabled,
  onPlayNext,
  onRemove,
}: QueueRowMenuProps) {
  const menu = useMotionMenu({ positioning: { placement: "bottom-end" } });
  return (
    <MotionMenuRoot handle={menu}>
      <MoreTrigger size={15} />
      <MenuPopup aria-label={MORE_TEXT}>
        <Menu.Item
          value="play-next"
          valueText="次に再生"
          disabled={!canPlayNext}
          onSelect={onPlayNext}
          className={menuItemClass()}
        >
          <span className={MENU_LABEL_CLASS}>次に再生</span>
        </Menu.Item>
        <Menu.Item
          value="remove"
          valueText="キューから外す"
          onSelect={onRemove}
          className={menuItemClass()}
        >
          <span className={MENU_LABEL_CLASS}>キューから外す</span>
        </Menu.Item>
        {onOpenWorkPage && (
          <>
            <Menu.Separator className={MENU_SEPARATOR_CLASS} />
            <Menu.Item
              value="work-page"
              valueText="作品ページを開く"
              disabled={workPageDisabled}
              onSelect={onOpenWorkPage}
              className={menuItemClass()}
            >
              <span className={MENU_LABEL_CLASS}>作品ページを開く</span>
            </Menu.Item>
          </>
        )}
      </MenuPopup>
    </MotionMenuRoot>
  );
}

interface QueueHeadingMenuProps {
  isFolder: boolean;
  onOpenWorkPage: (() => void) | null;
  workPageDisabled: boolean;
  onRemove: () => void;
}

/** 見出しの … */
export function QueueHeadingMenu({
  isFolder,
  onOpenWorkPage,
  workPageDisabled,
  onRemove,
}: QueueHeadingMenuProps) {
  const menu = useMotionMenu({ positioning: { placement: "bottom-end" } });
  const removeText = isFolder ? "このフォルダーを外す" : "この作品を外す";
  return (
    <MotionMenuRoot handle={menu}>
      <MoreTrigger size={14} />
      <MenuPopup aria-label={MORE_TEXT}>
        <Menu.Item
          value="remove"
          valueText={removeText}
          onSelect={onRemove}
          className={menuItemClass()}
        >
          <span className={MENU_LABEL_CLASS}>{removeText}</span>
        </Menu.Item>
        {onOpenWorkPage && (
          <>
            <Menu.Separator className={MENU_SEPARATOR_CLASS} />
            <Menu.Item
              value="work-page"
              valueText="作品ページを開く"
              disabled={workPageDisabled}
              onSelect={onOpenWorkPage}
              className={menuItemClass()}
            >
              <span className={MENU_LABEL_CLASS}>作品ページを開く</span>
            </Menu.Item>
          </>
        )}
      </MenuPopup>
    </MotionMenuRoot>
  );
}

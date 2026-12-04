import {
  useEffect,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type Ref,
} from "react";
import { Menu } from "@ark-ui/react/menu";
import { ALL_SMART_FOLDER_ID, type SmartFolder } from "@mimimilli/shared";
import { useLatest } from "../../../shared/lib/useLatest";
import { MenuLayerItem } from "../../../shared/ui/menu/MenuLayerItem";
import {
  MenuPopup,
  MotionMenuContextTrigger,
  MotionMenuRoot,
  useMotionMenu,
} from "../../../shared/ui/menu/MotionMenu";
import {
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../shared/ui/menu/menuStyles";

interface SidebarRowContextMenuProps {
  folders: readonly SmartFolder[];
  /** false の間（編集の状態・モバイル幅）は、アプリのメニューを開かず、ブラウザのメニューも出さない */
  enabled: boolean;
  /** 開く前に呼ぶ。グループ分けのクイックオーバーレイを閉じる */
  onBeforeOpen: () => void;
  onDuplicate: (folder: SmartFolder) => void;
  onEdit: (folder: SmartFolder) => void;
  onRemove: (folder: SmartFolder) => void;
  /** 行を並べる要素。ContextTrigger になる */
  children: ReactElement<{ ref?: Ref<HTMLElement> }>;
}

export default function SidebarRowContextMenu({
  folders,
  enabled,
  onBeforeOpen,
  onDuplicate,
  onEdit,
  onRemove,
  children,
}: SidebarRowContextMenuProps) {
  const [targetId, setTargetId] = useState<string | null>(null);
  const latest = useLatest({ enabled, folders, onBeforeOpen });
  const menu = useMotionMenu({ positioning: { placement: "bottom-start", gutter: 2 } });
  const target = folders.find((folder) => folder.id === targetId) ?? null;

  const { open, closeAndReturn } = menu;
  useEffect(() => {
    if (open && target === null) closeAndReturn();
  }, [open, target, closeAndReturn]);

  const resolveTarget = (event: ReactMouseEvent) => {
    const { enabled, folders, onBeforeOpen } = latest.current;
    const row = event.target instanceof Element ? event.target.closest("[data-sidebar-row]") : null;
    const id = row?.getAttribute("data-sidebar-row") ?? null;
    if (!enabled || id === null || !folders.some((folder) => folder.id === id)) return false;
    onBeforeOpen();
    setTargetId(id);
    return true;
  };

  return (
    <MotionMenuRoot handle={menu}>
      <MotionMenuContextTrigger resolveTarget={resolveTarget}>{children}</MotionMenuContextTrigger>
      <MenuPopup aria-label={target ? `「${target.name}」` : undefined}>
        {target && (
          <>
            <MenuLayerItem
              value="duplicate"
              valueText="複製"
              onSelect={() => onDuplicate(target)}
              className={menuItemClass()}
            >
              <span className={MENU_LABEL_CLASS}>複製…</span>
            </MenuLayerItem>
            <MenuLayerItem
              value="edit"
              valueText="編集"
              onSelect={() => onEdit(target)}
              className={menuItemClass()}
            >
              <span className={MENU_LABEL_CLASS}>編集…</span>
            </MenuLayerItem>
            {target.id !== ALL_SMART_FOLDER_ID && (
              <>
                <Menu.Separator className={MENU_SEPARATOR_CLASS} />
                <Menu.Item
                  value="remove"
                  valueText="削除"
                  onSelect={() => onRemove(target)}
                  className={menuItemClass({ danger: true })}
                >
                  <span className={MENU_LABEL_CLASS}>削除</span>
                </Menu.Item>
              </>
            )}
          </>
        )}
      </MenuPopup>
    </MotionMenuRoot>
  );
}

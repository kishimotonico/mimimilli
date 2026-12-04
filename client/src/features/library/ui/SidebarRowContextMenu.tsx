import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type Ref,
} from "react";
import { Menu } from "@ark-ui/react/menu";
import { ALL_SMART_FOLDER_ID, type SmartFolder } from "@mimimilli/shared";
import { useLatest } from "../../../shared/lib/useLatest";
import { MenuLayerItem } from "../../../shared/ui/menu/MenuLayerItem";
import { MenuPopup, MotionContextMenu, useMotionMenu } from "../../../shared/ui/menu/MotionMenu";
import {
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../shared/ui/menu/menuStyles";

const ROW_ATTR = "data-sidebar-row";

const rowOf = (id: string | null) =>
  id === null ? null : document.querySelector<HTMLElement>(`[${ROW_ATTR}="${CSS.escape(id)}"]`);

interface SidebarRowContextMenuProps {
  folders: readonly SmartFolder[];
  /** 開いているスマートフォルダー */
  activeFolderId: string | null;
  /** false の間（編集の状態・モバイル幅）は、アプリのメニューを開かず、ブラウザのメニューも出さない */
  enabled: boolean;
  /** 開く前に呼ぶ。グループ分けのクイックオーバーレイを閉じる */
  onBeforeOpen: () => void;
  onDuplicate: (folder: SmartFolder) => void;
  onEdit: (folder: SmartFolder) => void;
  onRemove: (folder: SmartFolder) => void;
  /** サイドバーのスクロール要素。見出し・余白の右クリックは resolveTarget で止める */
  children: ReactElement<{ ref?: Ref<HTMLElement> }>;
}

export default function SidebarRowContextMenu({
  folders,
  activeFolderId,
  enabled,
  onBeforeOpen,
  onDuplicate,
  onEdit,
  onRemove,
  children,
}: SidebarRowContextMenuProps) {
  const [targetId, setTargetId] = useState<string | null>(null);
  const activeAtOpen = useRef<string | null>(null);
  const latest = useLatest({ enabled, folders, activeFolderId, onBeforeOpen });
  const menu = useMotionMenu({ positioning: { placement: "bottom-start", gutter: 2 } });
  const target = folders.find((folder) => folder.id === targetId) ?? null;

  const { open, closeAndReturn } = menu;
  useEffect(() => {
    if (open && target === null) closeAndReturn();
  }, [open, target, closeAndReturn]);

  const resolveTarget = (event: ReactMouseEvent) => {
    const { enabled, folders, activeFolderId, onBeforeOpen } = latest.current;
    const row = event.target instanceof Element ? event.target.closest(`[${ROW_ATTR}]`) : null;
    const id = row?.getAttribute(ROW_ATTR) ?? null;
    if (!enabled || id === null || !folders.some((folder) => folder.id === id)) return false;
    onBeforeOpen();
    activeAtOpen.current = activeFolderId;
    setTargetId(id);
    return true;
  };

  // 右クリックした行へ戻す。メニューの操作で別のフォルダーが開いた（複製の保存など）なら、開いたフォルダーの行
  const returnFocusTo = () => {
    const { activeFolderId } = latest.current;
    const active = rowOf(activeFolderId);
    if (active && activeFolderId !== activeAtOpen.current) return active;
    return rowOf(targetId) ?? active;
  };

  return (
    <MotionContextMenu
      handle={menu}
      resolveTarget={resolveTarget}
      returnFocusTo={returnFocusTo}
      menu={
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
      }
    >
      {children}
    </MotionContextMenu>
  );
}

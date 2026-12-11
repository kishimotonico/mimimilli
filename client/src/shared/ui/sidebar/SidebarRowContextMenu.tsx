import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { useLatest } from "../../lib/useLatest";
import { MenuPopup, MotionContextMenu, useMotionMenu } from "../menu/MotionMenu";

const ROW_ATTR = "data-sidebar-row";

const rowOf = (id: string | null) =>
  id === null ? null : document.querySelector<HTMLElement>(`[${ROW_ATTR}="${CSS.escape(id)}"]`);

interface SidebarRowContextMenuProps {
  /** 右クリックを受ける行の ID（`data-sidebar-row`）。ここに無い行・見出し・余白は何も開かない */
  rowIds: readonly string[];
  /** 開いている行。メニューの操作で開く行が変わったとき、フォーカスをそこへ戻す */
  activeId: string | null;
  /** false の間（編集の状態・モバイル幅）は、アプリのメニューを開かず、ブラウザのメニューも出さない */
  enabled: boolean;
  /** 開く前に呼ぶ。グループ分けのクイックオーバーレイを閉じる */
  onBeforeOpen: () => void;
  /** メニューの名前（読み上げ） */
  label: (id: string) => string;
  /** メニューの中身。項目は MenuLayerItem・Menu.Item・Menu.Separator */
  items: (id: string) => ReactNode;
  /** 節の要素。右クリックはこの中だけを見る */
  children: ReactElement<{ ref?: Ref<HTMLElement> }>;
}

export default function SidebarRowContextMenu({
  rowIds,
  activeId,
  enabled,
  onBeforeOpen,
  label,
  items,
  children,
}: SidebarRowContextMenuProps) {
  const [targetId, setTargetId] = useState<string | null>(null);
  const activeAtOpen = useRef<string | null>(null);
  const latest = useLatest({ enabled, rowIds, activeId, onBeforeOpen });
  const menu = useMotionMenu({ positioning: { placement: "bottom-start", gutter: 2 } });
  const target = targetId !== null && rowIds.includes(targetId) ? targetId : null;

  const { open, closeAndReturn } = menu;
  useEffect(() => {
    if (open && target === null) closeAndReturn();
  }, [open, target, closeAndReturn]);

  // 開いている間、右クリックした行に地を付ける（`data-menu-open`）
  useEffect(() => {
    if (!open || target === null) return;
    const row = rowOf(target);
    row?.setAttribute("data-menu-open", "");
    return () => row?.removeAttribute("data-menu-open");
  }, [open, target]);

  const resolveTarget = (event: ReactMouseEvent) => {
    const { enabled, rowIds, activeId, onBeforeOpen } = latest.current;
    const row = event.target instanceof Element ? event.target.closest(`[${ROW_ATTR}]`) : null;
    const id = row?.getAttribute(ROW_ATTR) ?? null;
    if (!enabled || id === null || !rowIds.includes(id)) return false;
    onBeforeOpen();
    activeAtOpen.current = activeId;
    setTargetId(id);
    return true;
  };

  // 右クリックした行へ戻す。メニューの操作で別の行が開いた（複製の保存など）なら、開いた行
  const returnFocusTo = () => {
    const { activeId } = latest.current;
    const active = rowOf(activeId);
    if (active && activeId !== activeAtOpen.current) return active;
    return rowOf(targetId) ?? active;
  };

  return (
    <MotionContextMenu
      handle={menu}
      resolveTarget={resolveTarget}
      returnFocusTo={returnFocusTo}
      menu={
        <MenuPopup aria-label={target ? label(target) : undefined}>
          {target !== null && items(target)}
        </MenuPopup>
      }
    >
      {children}
    </MotionContextMenu>
  );
}

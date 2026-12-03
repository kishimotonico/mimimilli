import type { ReactNode } from "react";
import type { Work } from "@mimimilli/shared";
import { I } from "../../../../shared/ui/Icon";
import IconButton from "../../../../shared/ui/IconButton";
import type { BookmarkWorkMutation } from "../../../../entities/work/model/workMutations";
import { Menu } from "@ark-ui/react/menu";
import { MenuLayerItem } from "../../../../shared/ui/menu/MenuLayerItem";
import {
  MenuPopup,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../../../shared/ui/menu/MotionMenu";
import {
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../../shared/ui/menu/menuStyles";
import { WorkBookmarkButton, WorkBookmarkError } from "./WorkBookmarkButton";

interface WorkPageActionsProps {
  work: Work;
  bookmarkMutation: BookmarkWorkMutation;
  onOpenFiles: () => void;
  /** 再生履歴を消す。canClearHistory が false の間は項目が無効 */
  onClearHistory: () => void;
  canClearHistory: boolean;
  onUnregister: () => void;
  /** アクション列の末尾に足すもの */
  children?: ReactNode;
}

/** 作品ページのアクション列。♡・フォルダー（ファイルで開く）・…（その他）。 */
export function WorkPageActions({
  work,
  bookmarkMutation,
  onOpenFiles,
  onClearHistory,
  canClearHistory,
  onUnregister,
  children,
}: WorkPageActionsProps) {
  const menu = useMotionMenu({
    positioning: { placement: "bottom-end" },
    onEscapeKeyDown: () => bookmarkMutation.reset(),
  });

  return (
    <>
      <div className="mle-prv__actions">
        <WorkBookmarkButton work={work} bookmarkMutation={bookmarkMutation} />
        <IconButton
          icon={I.folder}
          label="ファイルで開く"
          tooltipDetail={work.physicalPath}
          size="sm"
          onClick={onOpenFiles}
        />
        <MotionMenuRoot handle={menu}>
          <MotionMenuTrigger>
            <IconButton
              icon={I.more}
              label="その他"
              size="sm"
              active={menu.open}
              onClick={() => bookmarkMutation.reset()}
            />
          </MotionMenuTrigger>
          <MenuPopup>
            <Menu.Item
              value="clear-history"
              valueText="再生履歴を消す"
              disabled={!canClearHistory}
              onSelect={onClearHistory}
              className={menuItemClass()}
            >
              <span className={MENU_LABEL_CLASS}>再生履歴を消す</span>
            </Menu.Item>
            <Menu.Separator className={MENU_SEPARATOR_CLASS} />
            <MenuLayerItem
              value="delete"
              valueText="登録解除"
              onSelect={onUnregister}
              className={menuItemClass({ danger: true })}
            >
              <span className={MENU_LABEL_CLASS}>登録解除</span>
            </MenuLayerItem>
          </MenuPopup>
        </MotionMenuRoot>
        {children}
      </div>
      <WorkBookmarkError bookmarkMutation={bookmarkMutation} />
    </>
  );
}

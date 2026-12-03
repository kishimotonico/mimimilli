import type { ReactNode } from "react";
import type { Work } from "@mimimilli/shared";
import { I } from "../../../../shared/ui/Icon";
import IconButton from "../../../../shared/ui/IconButton";
import type { BookmarkWorkMutation } from "../../../../entities/work/model/workMutations";
import { MenuLayerItem } from "../../../../shared/ui/menu/MenuLayerItem";
import {
  MenuPopup,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../../../shared/ui/menu/MotionMenu";
import { MENU_LABEL_CLASS, menuItemClass } from "../../../../shared/ui/menu/menuStyles";
import { WorkBookmarkButton, WorkBookmarkError } from "./WorkBookmarkButton";

interface WorkPageActionsProps {
  work: Work;
  bookmarkMutation: BookmarkWorkMutation;
  onOpenFiles: () => void;
  onUnregister: () => void;
  /** アクション列の末尾に足すもの */
  children?: ReactNode;
}

/** 作品ページのアクション列。♡・フォルダー（ファイルで開く）・…（その他）。 */
export function WorkPageActions({
  work,
  bookmarkMutation,
  onOpenFiles,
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

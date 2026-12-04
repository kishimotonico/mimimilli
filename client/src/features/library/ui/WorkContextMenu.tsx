import {
  cloneElement,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type Ref,
} from "react";
import { Menu } from "@ark-ui/react/menu";
import { AnimatePresence } from "motion/react";
import { useSetAtom } from "jotai";
import type { WorkListItem } from "@mimimilli/shared";
import { openWorkPageAtom } from "../../../entities/work/model/navigationActions";
import { usePlayWork } from "../../../entities/player/model/usePlayWork";
import { MenuLayerItem } from "../../../shared/ui/menu/MenuLayerItem";
import { MenuPopup, MotionContextMenu, useMotionMenu } from "../../../shared/ui/menu/MotionMenu";
import {
  MENU_COUNT_CLASS,
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../shared/ui/menu/menuStyles";
import { MOBILE_MEDIA_QUERY, useMediaQuery } from "../../../shared/ui/useMediaQuery";
import { useLatest } from "../../../shared/lib/useLatest";
import { findListEntry } from "./focusListEntry";
import { useLibraryBulkActions } from "./LibraryBulkActionsProvider";
import type { ReadyLibraryNavigation } from "../model/useLibraryNavigation";
import type { WorkIdsSource } from "../model/useLibraryQueries";
import { useWorkSelection } from "../model/useWorkSelection";
import WorkBackgroundMenuItems from "./WorkBackgroundMenuItems";
import WorkBulkUnregisterFlow from "./WorkBulkUnregisterFlow";
import WorkBulkTagDialog from "./WorkBulkTagDialog";

type MenuTarget =
  | { kind: "work"; ids: readonly string[]; clickedId: string }
  | { kind: "background" };

interface WorkContextMenuProps {
  nav: ReadyLibraryNavigation;
  works: readonly WorkListItem[];
  workIds: WorkIdsSource;
  /** 一覧の全件を選ぶ（背景のメニューの「すべて選択」） */
  onSelectAll: () => void;
  /** 一覧のスクロール要素。ContextTrigger になり、Delete・Backspace の登録解除もここで受ける */
  children: ReactElement<{
    ref?: Ref<HTMLElement>;
    onKeyDown?: (event: ReactKeyboardEvent) => void;
  }>;
}

export default function WorkContextMenu(props: WorkContextMenuProps) {
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  if (isMobile) return props.children;
  return <DesktopWorkContextMenu {...props} />;
}

function DesktopWorkContextMenu({
  nav,
  works,
  workIds,
  onSelectAll,
  children,
}: WorkContextMenuProps) {
  const selectionApi = useWorkSelection();
  const [unregisterIds, setUnregisterIds] = useState<readonly string[] | null>(null);
  const latest = useLatest({ selectionApi, unregisterBusy: unregisterIds !== null });
  const bulk = useLibraryBulkActions();
  const { playWork } = usePlayWork();
  const openWorkPage = useSetAtom(openWorkPageAtom);
  const [target, setTarget] = useState<MenuTarget>({ kind: "background" });
  const [tagIds, setTagIds] = useState<readonly string[] | null>(null);

  const menu = useMotionMenu({ positioning: { placement: "bottom-start", gutter: 2 } });

  const resolveTarget = (event: ReactMouseEvent) => {
    const row = event.target instanceof Element ? event.target.closest("[data-work-id]") : null;
    const id = row?.getAttribute("data-work-id") ?? null;
    if (id === null) {
      setTarget({ kind: "background" });
      return true;
    }
    const { selection, selectOnly } = latest.current.selectionApi;
    if (selection.ids.has(id)) {
      setTarget({ kind: "work", ids: [...selection.ids], clickedId: id });
    } else {
      selectOnly(id);
      setTarget({ kind: "work", ids: [id], clickedId: id });
    }
    return true;
  };

  const handleKeyDown = (event: ReactKeyboardEvent) => {
    children.props.onKeyDown?.(event);
    if (event.key !== "Delete" && event.key !== "Backspace") return;
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const ids = [...latest.current.selectionApi.selection.ids];
    if (ids.length === 0) return;
    event.preventDefault();
    if (latest.current.unregisterBusy) return;
    setUnregisterIds(ids);
  };

  const bookmarkedIds = useMemo(
    () => new Set(workIds.data?.bookmarkedIds),
    [workIds.data?.bookmarkedIds],
  );
  const targetIds = target.kind === "work" ? target.ids : [];
  const singleWork =
    targetIds.length === 1 ? (works.find((work) => work.id === targetIds[0]) ?? null) : null;

  const targetGone =
    target.kind === "work" &&
    (targetIds.length === 1
      ? singleWork === null
      : workIds.data !== undefined && targetIds.every((id) => !workIds.data?.ids.includes(id)));
  const { open, closeAndReturn } = menu;
  useEffect(() => {
    if (open && targetGone) closeAndReturn();
  }, [open, targetGone, closeAndReturn]);

  const allBookmarked: boolean | null =
    targetIds.length === 1
      ? (singleWork?.bookmarked ?? null)
      : workIds.data
        ? targetIds.every((id) => bookmarkedIds.has(id))
        : null;

  return (
    <>
      <MotionContextMenu
        handle={menu}
        resolveTarget={resolveTarget}
        returnFocusTo={() => findListEntry(target.kind === "work" ? target.clickedId : null)}
        menu={
          <MenuPopup aria-label={target.kind === "work" ? "作品" : "一覧"}>
            {target.kind === "work" ? (
              <>
                {singleWork && (
                  <Menu.Item
                    value="play"
                    valueText="再生"
                    disabled={singleWork.status !== "ok"}
                    onSelect={() => void playWork(singleWork, 0)}
                    className={menuItemClass()}
                  >
                    <span className={MENU_LABEL_CLASS}>再生</span>
                  </Menu.Item>
                )}
                <Menu.Item
                  value="bookmark"
                  valueText="お気に入り"
                  disabled={allBookmarked === null}
                  onSelect={() => void bulk.setBookmark(targetIds, allBookmarked !== true)}
                  className={menuItemClass()}
                >
                  <span className={MENU_LABEL_CLASS}>
                    {allBookmarked ? "お気に入りから外す" : "お気に入りに追加"}
                  </span>
                </Menu.Item>
                <MenuLayerItem
                  value="add-tag"
                  valueText="タグを追加"
                  onSelect={() => setTagIds(targetIds)}
                  className={menuItemClass()}
                >
                  <span className={MENU_LABEL_CLASS}>タグを追加…</span>
                </MenuLayerItem>
                {singleWork && (
                  <Menu.Item
                    value="open-page"
                    valueText="作品ページを開く"
                    onSelect={() => openWorkPage(singleWork.id)}
                    className={menuItemClass()}
                  >
                    <span className={MENU_LABEL_CLASS}>作品ページを開く</span>
                  </Menu.Item>
                )}
                <Menu.Separator className={MENU_SEPARATOR_CLASS} />
                <MenuLayerItem
                  value="unregister"
                  valueText="登録解除"
                  disabled={unregisterIds !== null}
                  onSelect={() => setUnregisterIds(targetIds)}
                  className={menuItemClass({ danger: true })}
                >
                  <span className={MENU_LABEL_CLASS}>登録解除…</span>
                  {targetIds.length >= 2 && (
                    <span className={MENU_COUNT_CLASS}>{targetIds.length}件</span>
                  )}
                </MenuLayerItem>
              </>
            ) : (
              <WorkBackgroundMenuItems
                nav={nav}
                hasWorks={works.length > 0}
                onSelectAll={onSelectAll}
              />
            )}
          </MenuPopup>
        }
      >
        {cloneElement(children, { onKeyDown: handleKeyDown })}
      </MotionContextMenu>
      <AnimatePresence>
        {tagIds && (
          <WorkBulkTagDialog
            key="tag"
            workIds={tagIds}
            onClose={() => setTagIds(null)}
            onSelect={(tag) => {
              const ids = tagIds;
              setTagIds(null);
              void bulk.addTag(ids, tag);
            }}
          />
        )}
      </AnimatePresence>
      {unregisterIds && (
        <WorkBulkUnregisterFlow
          ids={unregisterIds}
          nav={nav}
          works={works}
          onDone={() => setUnregisterIds(null)}
        />
      )}
    </>
  );
}

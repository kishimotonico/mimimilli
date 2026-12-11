import {
  useEffect,
  useMemo,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { Menu } from "@ark-ui/react/menu";
import { AnimatePresence } from "motion/react";
import { useSetAtom } from "jotai";
import type { ItemRef, WorkListItem } from "@mimimilli/shared";
import { AddToPlaylistSubMenu } from "../../../entities/playlist/ui/AddToPlaylistSubMenu";
import { usePlaylistAddFlow } from "../../../entities/playlist/ui/usePlaylistAddFlow";
import { openWorkInFilesAtom } from "../../../entities/file-system/model/navigationAtoms";
import { openWorkPageAtom } from "../../../entities/work/model/navigationActions";
import { usePlayWork } from "../../../entities/player/model/usePlayWork";
import { EnqueueMenuItems } from "../../../shared/ui/menu/EnqueueMenuItems";
import { MenuLayerItem } from "../../../shared/ui/menu/MenuLayerItem";
import { inListOrder } from "../model/inListOrder";
import {
  MenuPopup,
  MotionContextMenu,
  MotionSubMenu,
  useMotionMenu,
} from "../../../shared/ui/menu/MotionMenu";
import {
  MENU_COUNT_CLASS,
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../shared/ui/menu/menuStyles";
import { MOBILE_MEDIA_QUERY, useMediaQuery } from "../../../shared/ui/useMediaQuery";
import { useLatest } from "../../../shared/lib/useLatest";
import { findListEntry } from "./focusListEntry";
import { useWorkBulkActions } from "./WorkBulkActionsProvider";
import { useWorkSelection } from "../../../entities/library/model/useWorkSelection";
import { targetWorkIds } from "../../../entities/library/workSelection";
import WorkBulkTagDialog from "./WorkBulkTagDialog";
import type {
  WorkBackgroundMenuContext,
  WorkIdsSource,
  WorkUnregisterControl,
} from "./workResultsProps";

type MenuTarget =
  | { kind: "work"; ids: readonly string[]; clickedId: string }
  | { kind: "background" };

const NO_IDS: readonly string[] = [];

interface WorkContextMenuProps {
  works: readonly WorkListItem[];
  workIds: WorkIdsSource;
  unregister: WorkUnregisterControl;
  /** 一覧の全件を選ぶ（背景のメニューの「すべて選択」） */
  onSelectAll: () => void;
  /** 背景のメニューの中身。メニューが開いている間だけ描かれる */
  backgroundMenuItems: (context: WorkBackgroundMenuContext) => ReactNode;
  /** 一覧のスクロール要素。ContextTrigger になる */
  children: ReactElement<{ ref?: Ref<HTMLElement> }>;
}

export default function WorkContextMenu(props: WorkContextMenuProps) {
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  if (isMobile) return props.children;
  return <DesktopWorkContextMenu {...props} />;
}

function DesktopWorkContextMenu({
  works,
  workIds,
  unregister,
  onSelectAll,
  backgroundMenuItems,
  children,
}: WorkContextMenuProps) {
  const selectionApi = useWorkSelection();
  const latest = useLatest({ selectionApi });
  const bulk = useWorkBulkActions();
  const { playWork, enqueueWorks } = usePlayWork();
  const openWorkPage = useSetAtom(openWorkPageAtom);
  const openWorkInFiles = useSetAtom(openWorkInFilesAtom);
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
    if (!selection.ids.has(id)) selectOnly(id);
    setTarget({ kind: "work", ids: targetWorkIds(selection.ids, id), clickedId: id });
    return true;
  };

  const bookmarkedIds = useMemo(
    () => new Set(workIds.data?.bookmarkedIds),
    [workIds.data?.bookmarkedIds],
  );
  const targetIds = target.kind === "work" ? target.ids : NO_IDS;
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

  const statusOf = new Map(works.map((work) => [work.id, work.status]));
  const noneEnqueueable = targetIds.every((id) => (statusOf.get(id) ?? "ok") !== "ok");
  const enqueueTargets = (at: "next" | "end") => {
    const rank = workIds.data?.ids ?? works.map((work) => work.id);
    void enqueueWorks(inListOrder(targetIds, rank), at);
  };

  const rankedIds = workIds.data?.ids;
  const playlistRefs = useMemo<ItemRef[]>(
    () =>
      inListOrder(targetIds, rankedIds ?? works.map((work) => work.id)).map((workId) => ({
        kind: "work" as const,
        workId,
      })),
    [targetIds, rankedIds, works],
  );
  const playlistFlow = usePlaylistAddFlow();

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
                    onSelect={() => void playWork(singleWork)}
                    className={menuItemClass()}
                  >
                    <span className={MENU_LABEL_CLASS}>再生</span>
                  </Menu.Item>
                )}
                <MotionSubMenu label="キューに追加" disabled={noneEnqueueable}>
                  <EnqueueMenuItems onEnqueue={enqueueTargets} />
                </MotionSubMenu>
                <AddToPlaylistSubMenu
                  refs={playlistRefs}
                  onAdd={playlistFlow.add}
                  onNewPlaylist={playlistFlow.requestNew}
                />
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
                {singleWork && (
                  <Menu.Item
                    value="open-files"
                    valueText="ファイルで開く"
                    onSelect={() =>
                      openWorkInFiles({
                        relativePath: singleWork.relativePath,
                        status: singleWork.status,
                        placementKind: singleWork.placementKind,
                      })
                    }
                    className={menuItemClass()}
                  >
                    <span className={MENU_LABEL_CLASS}>ファイルで開く</span>
                  </Menu.Item>
                )}
                <Menu.Separator className={MENU_SEPARATOR_CLASS} />
                <MenuLayerItem
                  value="unregister"
                  valueText="登録解除"
                  disabled={unregister.busy}
                  onSelect={() => unregister.start(targetIds)}
                  className={menuItemClass({ danger: true })}
                >
                  <span className={MENU_LABEL_CLASS}>登録解除…</span>
                  {targetIds.length >= 2 && (
                    <span className={MENU_COUNT_CLASS}>{targetIds.length}件</span>
                  )}
                </MenuLayerItem>
              </>
            ) : (
              backgroundMenuItems({ hasWorks: works.length > 0, onSelectAll })
            )}
          </MenuPopup>
        }
      >
        {children}
      </MotionContextMenu>
      {playlistFlow.dialog}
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
    </>
  );
}

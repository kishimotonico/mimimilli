import { Fragment, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { Menu } from "@ark-ui/react/menu";
import {
  ALL_SMART_FOLDER_ID,
  type NormalizedTag,
  type SmartFolder,
  type TagPrefix,
} from "@mimimilli/shared";
import { folderGrouping } from "../../../entities/library/resolveLibraryView";
import { getGroupByLabel } from "../../../entities/library/smartFolderDefinitions";
import { smartFolderCountsQueryOptions } from "../../../entities/smart-folder/queryOptions";
import { useHoverGroupCoordinator } from "../../../shared/lib/useHoverGroupCoordinator";
import Button from "../../../shared/ui/Button";
import { I } from "../../../shared/ui/Icon";
import IconButton from "../../../shared/ui/IconButton";
import { MOBILE_MEDIA_QUERY, useMediaQuery } from "../../../shared/ui/useMediaQuery";
import { MenuLayerItem } from "../../../shared/ui/menu/MenuLayerItem";
import {
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../shared/ui/menu/menuStyles";
import { workDragIds } from "../../../entities/work/model/workDrag";
import { reorderIds } from "../../../shared/ui/sidebar/model/reorder";
import SidebarEditRow from "../../../shared/ui/sidebar/SidebarEditRow";
import SidebarRowContextMenu from "../../../shared/ui/sidebar/SidebarRowContextMenu";
import { useSidebarScrollRef } from "../../../shared/ui/sidebar/SidebarScroll";
import SidebarSection from "../../../shared/ui/sidebar/SidebarSection";
import { useSidebarReorder } from "../../../shared/ui/sidebar/useSidebarReorder";
import { smartFolderDialogAtom } from "../model/atoms";
import { buildFilterTag } from "../model/libraryPresentation";
import { buildSidebarRows, SMART_FOLDER_DRAG_TYPE } from "../model/sidebarRows";
import type { WorkDropAction } from "../model/workDrop";
import { missingTemplates } from "../model/smartFolderEditing";
import { useSidebarWorkDrop } from "./useSidebarWorkDrop";
import { useSmartFolderEditor } from "../model/useSmartFolderEditor";
import GroupValuePopover from "./GroupValuePopover";
import SidebarAddMenu from "./SidebarAddMenu";
import SidebarRowItem from "./SidebarRowItem";

export type SidebarFolders =
  | { status: "ready"; folders: SmartFolder[] }
  | { status: "pending" }
  | { status: "error"; onRetry: () => void };

interface LibrarySidebarPanelProps {
  folders: SidebarFolders;
  /** 開いているスマートフォルダー。作品ページでも元のスマートフォルダーを指す */
  activeFolderId: string | null;
  activeGroup: string | null;
  tagPrefixes: TagPrefix[];
  /** 値・チップ・検索語のどれかで絞り込んでいるか。絞り込みがあれば＋メニューに「今の検索を保存」を出す */
  filtered: boolean;
  /** 「今の検索を保存」。保存のダイアログを開く */
  onSaveSearch: () => void;
  onOpenFolder: (folderId: string) => void;
  /** クイックオーバーレイの値。主クリックも Ctrl+クリックもその値の作品一覧へ進む */
  onOpenGroupValue: (folderId: string, group: string) => void;
  /** クイックオーバーレイの追加ボタン */
  onAddTag: (tag: NormalizedTag) => void;
  /** 作品が行へ落ちた。お気に入りにする／タグを付ける */
  onDropWorks: (action: WorkDropAction, ids: readonly string[]) => void;
}

/** props は開いているライブラリの状態とその操作（LibrarySidebarSection が view・route から渡す）。
 *  サイドバー自身の編集（並べ替え・追加・編集・削除・ダイアログ）と表示だけの状態はここで持つ */
export default function LibrarySidebarPanel({
  folders,
  activeFolderId,
  activeGroup,
  tagPrefixes,
  filtered,
  onSaveSearch,
  onOpenFolder,
  onOpenGroupValue,
  onAddTag,
  onDropWorks,
}: LibrarySidebarPanelProps) {
  const editor = useSmartFolderEditor();
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  const [editing, setEditing] = useState(false);
  const triggerIdPrefix = useId();
  const setDialog = useSetAtom(smartFolderDialogAtom);
  const {
    openKey: overlayFolderId,
    ownerToken,
    registerPanelEl,
    getTriggerHandlers,
    getPanelHandlers,
    openImmediately,
    close: closeOverlay,
  } = useHoverGroupCoordinator();
  const readyFolders = folders.status === "ready" ? folders.folders : [];
  const { data: counts } = useQuery(smartFolderCountsQueryOptions);
  const rows = buildSidebarRows(readyFolders, counts);

  const scrollRef = useSidebarScrollRef();
  const workDropEnabled = !editing && !isMobile;
  const workDragging = useSidebarWorkDrop({
    enabled: workDropEnabled,
    scrollRef,
    onDragStart: closeOverlay,
    onDrop: onDropWorks,
  });

  const { saving: reordering } = useSidebarReorder({
    enabled: editing,
    dragType: SMART_FOLDER_DRAG_TYPE,
    computeOrder: (sourceId, targetId, operation) =>
      reorderIds(
        readyFolders.map((folder) => folder.id),
        sourceId,
        targetId,
        operation,
      ),
    reorder: editor.reorder,
    onDragStart: closeOverlay,
  });

  const startEditing = () => {
    closeOverlay();
    setEditing(true);
  };

  return (
    <SidebarRowContextMenu
      rowIds={readyFolders.map((folder) => folder.id)}
      activeId={activeFolderId}
      enabled={!editing && !isMobile}
      onBeforeOpen={closeOverlay}
      label={(id) => `「${readyFolders.find((folder) => folder.id === id)?.name ?? ""}」`}
      items={(id) => {
        const folder = readyFolders.find((candidate) => candidate.id === id);
        if (!folder) return null;
        return (
          <>
            <MenuLayerItem
              value="duplicate"
              valueText="複製"
              onSelect={() => setDialog({ kind: "duplicate", folder })}
              className={menuItemClass()}
            >
              <span className={MENU_LABEL_CLASS}>複製…</span>
            </MenuLayerItem>
            <MenuLayerItem
              value="edit"
              valueText="編集"
              onSelect={() => setDialog({ kind: "edit", folder })}
              className={menuItemClass()}
            >
              <span className={MENU_LABEL_CLASS}>編集…</span>
            </MenuLayerItem>
            {folder.id !== ALL_SMART_FOLDER_ID && (
              <>
                <Menu.Separator className={MENU_SEPARATOR_CLASS} />
                <Menu.Item
                  value="remove"
                  valueText="削除"
                  onSelect={() => void editor.remove(folder)}
                  className={menuItemClass({ danger: true })}
                >
                  <span className={MENU_LABEL_CLASS}>削除</span>
                </Menu.Item>
              </>
            )}
          </>
        );
      }}
    >
      <SidebarSection
        sectionId="library"
        opensOnDrag={(data) => workDragIds(data) !== null}
        title="ライブラリ"
        editing={editing}
        onDone={() => setEditing(false)}
        actions={
          folders.status === "ready" && (
            <>
              <SidebarAddMenu
                canSaveSearch={filtered}
                templates={missingTemplates(readyFolders)}
                onSaveSearch={onSaveSearch}
                onAddGroup={() => setDialog({ kind: "group" })}
                onAddTemplate={(templateId) => void editor.addFromTemplate(templateId)}
              />
              <IconButton
                icon={I.edit}
                label="編集"
                size="xs"
                tone="muted"
                onClick={startEditing}
              />
            </>
          )
        }
      >
        {rows.map((row, index) => {
          const folder = readyFolders[index]!;
          const grouping = folderGrouping(folder);
          const triggerId = `${triggerIdPrefix}-${row.id}`;
          const ownsOverlay = overlayFolderId === row.id;
          const open = ownsOverlay && !editing;
          const token = ownsOverlay ? ownerToken : null;
          return (
            <Fragment key={row.id}>
              {editing ? (
                <SidebarEditRow
                  id={row.id}
                  name={row.name}
                  icon={row.icon}
                  dragType={SMART_FOLDER_DRAG_TYPE}
                  canRemove={folder.id !== ALL_SMART_FOLDER_ID}
                  draggableEnabled={!isMobile}
                  dragLocked={reordering}
                  renaming={null}
                  onEdit={() => setDialog({ kind: "edit", folder })}
                  onRemove={() => void editor.remove(folder)}
                />
              ) : (
                <SidebarRowItem
                  row={row}
                  id={triggerId}
                  isActive={activeFolderId === row.id}
                  isOverlayOpen={open}
                  workDropEnabled={workDropEnabled}
                  workDragging={workDragging}
                  onSelect={() => {
                    closeOverlay();
                    onOpenFolder(row.id);
                  }}
                  getTriggerHandlers={getTriggerHandlers}
                  openImmediately={openImmediately}
                />
              )}
              {grouping && (
                <GroupValuePopover
                  placement="right"
                  open={open}
                  triggerId={triggerId}
                  restoreFocus={overlayFolderId === null || ownsOverlay}
                  list={{
                    // 値へ進むとチップと検索語が消えるので、絞り込み無しで数える。
                    scope: { query: folder.query, definition: folder.query },
                    groupBy: grouping.groupBy,
                    groupSort: grouping.groupSort,
                    groupByLabel: getGroupByLabel(grouping.groupBy, tagPrefixes),
                    selectedValue: row.id === activeFolderId ? activeGroup : null,
                    onSelectValue: (value) => onOpenGroupValue(row.id, value),
                    // 追加年はタグにならないので「＋」を出さない
                    ...(grouping.groupBy.kind === "addedYear"
                      ? {}
                      : {
                          onAddValue: (value: string) =>
                            onAddTag(buildFilterTag(grouping.groupBy, value)),
                        }),
                  }}
                  onClose={() => {
                    if (ownsOverlay) closeOverlay();
                  }}
                  panelHandlers={token ? getPanelHandlers(token) : undefined}
                  onPanelElChange={token ? (el) => registerPanelEl(token, el) : undefined}
                />
              )}
            </Fragment>
          );
        })}
        {folders.status === "error" && (
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> はフォーム計算結果向けの意味を持つため、読み込み失敗通知には role="status" を使う
          <div className="mll-sidebar__error" role="status" aria-live="polite">
            <span>一覧の取得に失敗しました</span>
            <Button variant="ghost" icon={I.refresh} onClick={folders.onRetry}>
              再試行
            </Button>
          </div>
        )}
      </SidebarSection>
    </SidebarRowContextMenu>
  );
}

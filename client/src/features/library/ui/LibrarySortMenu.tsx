import { useState } from "react";
import { Menu } from "@ark-ui/react/menu";
import { useSetAtom } from "jotai";
import type { GroupBy, GroupSortId, SortId } from "@mimimilli/shared";
import type { LibraryViewState } from "../../../entities/library/model/libraryViewState";
import { shallowEqual } from "../../../shared/lib/shallowEqual";
import { SORT_OPTIONS } from "../../../entities/library/types";
import { reshuffleLibrarySeedAtom } from "../../../entities/library/model/navigationActions";
import {
  useLibraryActions,
  useLibraryViewSelect,
} from "../../../entities/library/model/libraryNavigationHooks";
import { useSmartFolderEditor } from "../model/useSmartFolderEditor";
import { getGroupSortLabel, groupSortOptions } from "../model/groupValueSort";
import { I } from "../../../shared/ui/Icon";
import IconButton from "../../../shared/ui/IconButton";
import {
  MenuPopup,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../../shared/ui/menu/MotionMenu";
import { MenuCheckColumn, MenuCheckSpacer } from "../../../shared/ui/menu/MenuCheckColumn";
import {
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../shared/ui/menu/menuStyles";

function getSortLabel(sortId: SortId): string | undefined {
  return SORT_OPTIONS.find((opt) => opt.id === sortId)?.label;
}

/** 並びのメニューに要る項目だけ。検索語の入力で描き直さない */
type SortView =
  | { kind: "works"; folderId: string; sort: SortId; sortDeviates: boolean }
  | {
      kind: "value-list";
      folderId: string;
      groupBy: GroupBy;
      groupSort: GroupSortId;
      groupSortDeviates: boolean;
    };

function selectSortView(state: LibraryViewState): SortView | null {
  if (state.foldersStatus !== "ready") return null;
  const { view } = state;
  return view.kind === "works"
    ? {
        kind: "works",
        folderId: view.folder.id,
        sort: view.sort,
        sortDeviates: view.sortDeviates,
      }
    : {
        kind: "value-list",
        folderId: view.folder.id,
        groupBy: view.groupBy,
        groupSort: view.groupSort,
        groupSortDeviates: view.groupSortDeviates,
      };
}

function sameSortView(a: SortView | null, b: SortView | null): boolean {
  return a === null || b === null ? a === b : shallowEqual(a, b);
}

// 結果面が値一覧のときは今の値の並び（8種）、作品一覧のときは今の並び（9種）を、どちらも履歴エントリーの
// 状態（ADR-0041）として変える。今の並びが解決後の既定から外れているときだけ「このソートを既定にする」を出し、
// スマートフォルダーの既定の並び（値一覧なら値の並び）として保存する。
export default function LibrarySortMenu() {
  const view = useLibraryViewSelect(selectSortView, sameSortView);
  const { setSort, setGroupSort } = useLibraryActions();
  if (view === null) {
    // 一覧が無い間は既定の並びが分からないので操作させない
    return (
      <div className="flex items-center">
        <IconButton size="sm" icon={I.sort} label="ソート" disabled />
      </div>
    );
  }
  return <ReadySortMenu view={view} setSort={setSort} setGroupSort={setGroupSort} />;
}

function ReadySortMenu({
  view,
  setSort,
  setGroupSort,
}: {
  view: SortView;
  setSort: (sort: SortId) => void;
  setGroupSort: (groupSort: GroupSortId) => void;
}) {
  const editor = useSmartFolderEditor();
  const [savingDefault, setSavingDefault] = useState(false);
  const reshuffle = useSetAtom(reshuffleLibrarySeedAtom);

  const sort = view.kind === "works" ? view.sort : null;
  const currentSortLabel =
    view.kind === "value-list"
      ? getGroupSortLabel(view.groupSort, view.groupBy)
      : sort && getSortLabel(sort);

  const saveAsDefault = async () => {
    setSavingDefault(true);
    if (view.kind === "value-list") {
      await editor.patch(
        view.folderId,
        { groupSort: view.groupSort },
        { failureMessage: "ソートを既定にできませんでした" },
      );
    } else {
      await editor.patch(
        view.folderId,
        { sort: { id: view.sort, fixed: false } },
        { failureMessage: "ソートを既定にできませんでした" },
      );
    }
    setSavingDefault(false);
  };

  const buttonTooltip = currentSortLabel ? `ソート: ${currentSortLabel}` : "ソート";

  const options: { id: string; label: string; select: () => void }[] =
    view.kind === "value-list"
      ? groupSortOptions(view.groupBy).map(({ id, label }) => ({
          id,
          label,
          select: () => setGroupSort(id),
        }))
      : SORT_OPTIONS.map(({ id, label }) => ({ id, label, select: () => setSort(id) }));
  const currentValue = view.kind === "value-list" ? view.groupSort : sort;
  const menu = useMotionMenu({
    positioning: { placement: "bottom-end" },
    initialHighlight: currentValue,
  });

  const showReshuffle = view.kind === "works" && sort === "random";
  const canSaveAsDefault =
    (view.kind === "works" && view.sortDeviates) ||
    (view.kind === "value-list" && view.groupSortDeviates);

  return (
    <div className="flex items-center">
      <MotionMenuRoot handle={menu}>
        <MotionMenuTrigger>
          <IconButton
            size="sm"
            icon={I.sort}
            label="ソート"
            tooltip={buttonTooltip}
            active={menu.open}
          />
        </MotionMenuTrigger>
        {showReshuffle && (
          <IconButton
            size="sm"
            icon={I.refresh}
            label="並べ直す"
            tooltip="別の順に並べ直す"
            onClick={() => reshuffle()}
          />
        )}
        <MenuPopup aria-label="ソート">
          <Menu.RadioItemGroup
            value={currentValue ?? undefined}
            onValueChange={({ value }) => options.find((opt) => opt.id === value)?.select()}
          >
            {options.map((opt) => (
              <Menu.RadioItem
                key={opt.id}
                value={opt.id}
                valueText={opt.label}
                className={menuItemClass()}
              >
                <MenuCheckColumn />
                <span className={MENU_LABEL_CLASS}>{opt.label}</span>
              </Menu.RadioItem>
            ))}
          </Menu.RadioItemGroup>
          {canSaveAsDefault && (
            <>
              <Menu.Separator className={MENU_SEPARATOR_CLASS} />
              <Menu.Item
                value="save-default"
                valueText="このソートを既定にする"
                disabled={savingDefault}
                onSelect={() => void saveAsDefault()}
                className={menuItemClass()}
              >
                <MenuCheckSpacer />
                <span className={MENU_LABEL_CLASS}>このソートを既定にする</span>
              </Menu.Item>
            </>
          )}
        </MenuPopup>
      </MotionMenuRoot>
    </div>
  );
}

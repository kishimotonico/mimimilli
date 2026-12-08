import { Menu } from "@ark-ui/react/menu";
import { useAtom } from "jotai";
import type { ViewMode } from "../../../entities/library/types";
import { MenuCheckColumn } from "../../../shared/ui/menu/MenuCheckColumn";
import { MenuLayerItem } from "../../../shared/ui/menu/MenuLayerItem";
import {
  MENU_LABEL_CLASS,
  MENU_SEPARATOR_CLASS,
  menuItemClass,
} from "../../../shared/ui/menu/menuStyles";
import { libraryViewModeAtom } from "../model/atoms";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";
import { useSaveSearch } from "../model/useSaveSearch";
import type { WorkBackgroundMenuContext } from "../../../widgets/work-list/ui/workResultsProps";

const VIEW_MODES: { value: ViewMode; label: string }[] = [
  { value: "list", label: "リスト" },
  { value: "grid", label: "グリッド" },
];

/** 一覧の背景のメニューの中身。メニューが開いている間だけマウントされる */
export default function WorkBackgroundMenuItems({
  view,
  hasWorks,
  onSelectAll,
}: WorkBackgroundMenuContext & { view: ResolvedLibraryView }) {
  const saveSearch = useSaveSearch(view);
  const [viewMode, setViewMode] = useAtom(libraryViewModeAtom);
  return (
    <>
      <Menu.Item
        value="select-all"
        valueText="すべて選択"
        disabled={!hasWorks}
        onSelect={onSelectAll}
        className={menuItemClass()}
      >
        <span className={MENU_LABEL_CLASS}>すべて選択</span>
      </Menu.Item>
      <Menu.Separator className={MENU_SEPARATOR_CLASS} />
      <Menu.RadioItemGroup
        value={viewMode}
        onValueChange={({ value }) => setViewMode(value === "grid" ? "grid" : "list")}
      >
        {VIEW_MODES.map(({ value, label }) => (
          <Menu.RadioItem key={value} value={value} valueText={label} className={menuItemClass()}>
            <MenuCheckColumn />
            <span className={MENU_LABEL_CLASS}>{label}</span>
          </Menu.RadioItem>
        ))}
      </Menu.RadioItemGroup>
      {saveSearch.ops.some((op) => op !== "reset") && (
        <>
          <Menu.Separator className={MENU_SEPARATOR_CLASS} />
          {saveSearch.ops.includes("overwrite") && (
            <Menu.Item
              value="overwrite"
              valueText="上書き"
              onSelect={() => void saveSearch.overwrite()}
              className={menuItemClass()}
            >
              <span className={MENU_LABEL_CLASS}>{`「${view.folder.name}」を上書き`}</span>
            </Menu.Item>
          )}
          <MenuLayerItem
            value="save"
            valueText="検索を保存"
            onSelect={saveSearch.openSaveDialog}
            className={menuItemClass()}
          >
            <span className={MENU_LABEL_CLASS}>
              {saveSearch.ops.includes("saveAs") ? "別名で保存" : "検索を保存"}
            </span>
          </MenuLayerItem>
        </>
      )}
    </>
  );
}

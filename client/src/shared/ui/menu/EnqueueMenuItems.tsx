import { Menu } from "@ark-ui/react/menu";
import { MENU_LABEL_CLASS, menuItemClass } from "./menuStyles";

/** 「次に再生」「末尾に追加」の2項目 */
export function EnqueueMenuItems({ onEnqueue }: { onEnqueue: (at: "next" | "end") => void }) {
  return (
    <>
      <Menu.Item
        value="play-next"
        valueText="次に再生"
        onSelect={() => onEnqueue("next")}
        className={menuItemClass()}
      >
        <span className={MENU_LABEL_CLASS}>次に再生</span>
      </Menu.Item>
      <Menu.Item
        value="add-end"
        valueText="末尾に追加"
        onSelect={() => onEnqueue("end")}
        className={menuItemClass()}
      >
        <span className={MENU_LABEL_CLASS}>末尾に追加</span>
      </Menu.Item>
    </>
  );
}

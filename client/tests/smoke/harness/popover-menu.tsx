import { Menu } from "@ark-ui/react/menu";
import { AnimatePresence } from "motion/react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  MenuPopup,
  MotionMenuRoot,
  MotionMenuTrigger,
  useMotionMenu,
} from "../../../src/shared/ui/menu/MotionMenu";
import {
  MotionPopoverRoot,
  MotionPopoverTrigger,
  PopoverPopup,
  useMotionPopover,
} from "../../../src/shared/ui/popover/MotionPopover";
import DialogLayer from "../../../src/shared/ui/dialog/DialogLayer";

function NestedMenu() {
  const handle = useMotionMenu();
  return (
    <MotionMenuRoot handle={handle}>
      <MotionMenuTrigger>
        <button type="button">メニューを開く</button>
      </MotionMenuTrigger>
      <MenuPopup>
        <Menu.Item value="item">メニュー項目</Menu.Item>
      </MenuPopup>
    </MotionMenuRoot>
  );
}

function DialogHost({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(false);
  const handle = useMotionPopover({ open, onOpenChange: (details) => setOpen(details.open) });
  return (
    <DialogLayer label="親ダイアログ" onClose={onClose}>
      <MotionPopoverRoot handle={handle}>
        <MotionPopoverTrigger>
          <button type="button">ポップオーバーを開く</button>
        </MotionPopoverTrigger>
        <PopoverPopup aria-label="ポップオーバー">
          <NestedMenu />
        </PopoverPopup>
      </MotionPopoverRoot>
      <button type="button">末尾</button>
      <button type="button" hidden>
        末尾の後の非表示
      </button>
      <button type="button" disabled>
        末尾の後の無効
      </button>
    </DialogLayer>
  );
}

function App() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        ダイアログを開く
      </button>
      <AnimatePresence>{open && <DialogHost onClose={() => setOpen(false)} />}</AnimatePresence>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);

import type { WorkspacePath } from "@mimimilli/shared";
import { lazy, Suspense, useCallback } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { AnimatePresence } from "motion/react";
import { activeModalAtom } from "../../shared/model/activeModalAtom";

const SettingsModal = lazy(() => import("../../features/settings/ui/SettingsModal"));
const ScanModal = lazy(() => import("../../features/scan/ui/ScanModal"));
const CommandPalette = lazy(() => import("../../features/palette/ui/CommandPalette"));

interface AppModalsProps {
  lastScanTime: string | null;
  onChangeFolder: (path: string) => Promise<unknown>;
  onExport: () => void;
  onOpenFiles: (path: WorkspacePath) => void;
  onOpenWorkPage: (workId: string) => void;
}

// activeModalAtom を読む唯一の場所。どのモーダルを表示するかの判断をここへ集約し、
// 各モーダル本体（SettingsModal / ScanModal）は props 駆動のまま保つ。
export default function AppModals({
  lastScanTime,
  onChangeFolder,
  onExport,
  onOpenFiles,
  onOpenWorkPage,
}: AppModalsProps) {
  const activeModal = useAtomValue(activeModalAtom);
  const setActiveModal = useSetAtom(activeModalAtom);
  const handleClose = useCallback(() => setActiveModal(null), [setActiveModal]);

  return (
    <AnimatePresence>
      {activeModal?.kind === "settings" && (
        <Suspense key="settings" fallback={null}>
          <SettingsModal
            onClose={handleClose}
            onChangeFolder={onChangeFolder}
            onExport={onExport}
          />
        </Suspense>
      )}
      {activeModal?.kind === "palette" && (
        <Suspense key="palette" fallback={null}>
          <CommandPalette onClose={handleClose} />
        </Suspense>
      )}
      {activeModal?.kind === "scan" && (
        <Suspense key="scan" fallback={null}>
          <ScanModal
            lastScanTime={lastScanTime}
            onClose={handleClose}
            onOpenFiles={onOpenFiles}
            onOpenWorkPage={onOpenWorkPage}
          />
        </Suspense>
      )}
    </AnimatePresence>
  );
}

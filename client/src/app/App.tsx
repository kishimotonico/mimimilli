// App: アプリ全体のオーケストレーション。
// - 設定・スキャン・フォルダー変更を TanStack Query で管理
// - 再生は最終 resume 保存のみ（開始は各画面が、root 再設定時の停止は rootReconfigurationController が呼ぶ。state は leaf で購読）
// - レイアウトは AppShell に委譲

import { useState, useCallback, useEffect } from "react";
import { MotionConfig } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { usePlayerActions } from "../entities/player/model/usePlayerActions";
import PlayerRuntime from "../features/player/ui/PlayerRuntime";
import ReconfigurationReadyEffect from "./ReconfigurationReadyEffect";
import ReconfigurationEntryEffect from "./ReconfigurationEntryEffect";
import AppShell from "./AppShell";
import AppBody from "./AppBody";
import TopBar from "./ui/TopBar";
import AddressBar from "./ui/AddressBar";
import { SETTINGS_QUERY_KEYS } from "../entities/settings/queryKeys";
import PlayerDock from "../features/player/ui/PlayerDock";
import FocusMode from "../features/player/ui/FocusMode";
import { resolveAppStartupState } from "./model/resolveAppStartupState";
import RootConfigurationScreen from "../features/setup/ui/RootConfigurationScreen";
import StartupErrorScreen from "./ui/StartupErrorScreen";
import SmartFolderDialogHost from "../features/library/ui/SmartFolderDialogHost";
import LibrarySidebarSection from "../features/library/ui/LibrarySidebarSection";
import LibrarySidebarStats from "../features/library/ui/LibrarySidebarStats";
import SidebarShell from "../shared/ui/sidebar/SidebarShell";
import { LIBRARY_ROOT_LABEL } from "../entities/library/rootLabel";
import { LibraryNavigationProvider } from "../entities/library/ui/LibraryNavigationProvider";
import { WorkBulkActionsProvider } from "../widgets/work-list/ui/WorkBulkActionsProvider";
import GlobalToast from "./ui/GlobalToast";
import AppModals from "./ui/AppModals";
import { activeModalAtom } from "../shared/model/activeModalAtom";
import type { RootReconfigurationState, Settings, WorkspacePath } from "@mimimilli/shared";
import { useDownloadLibraryExport } from "../features/library/useDownloadLibraryExport";
import { startRootReconfiguration } from "../entities/settings/api";
import { runStartRootReconfiguration } from "./model/runStartRootReconfiguration";
import { useRootReconfigurationController } from "./model/useRootReconfigurationController";
import { useSettingsQuery } from "../entities/settings/useSettingsQuery";
import { openPathInFilesAtom } from "../entities/file-system/model/navigationAtoms";
import { openWorkPageAtom } from "../entities/work/model/navigationActions";

export default function App() {
  const player = usePlayerActions();
  const queryClient = useQueryClient();
  const openPathInFiles = useSetAtom(openPathInFilesAtom);
  const openWorkPage = useSetAtom(openWorkPageAtom);
  const setActiveModal = useSetAtom(activeModalAtom);

  // ── Settings ─────────────────────────────────────────────
  const settingsQuery = useSettingsQuery();
  const settings = settingsQuery.data;
  // 再試行中（isPending===true・error===null に巻き戻る）でも起動エラー画面の文脈を保つため、
  // 直近のエラーを保持する。成功したら破棄する
  const [lastStartupError, setLastStartupError] = useState<unknown>(undefined);
  if (settingsQuery.isError && settingsQuery.error !== lastStartupError) {
    setLastStartupError(settingsQuery.error);
  } else if (settingsQuery.isSuccess && lastStartupError !== undefined) {
    setLastStartupError(undefined);
  }
  const startupState = resolveAppStartupState({
    isPending: settingsQuery.isPending,
    isError: settingsQuery.isError,
    data: settings,
    hasErroredBefore: lastStartupError !== undefined,
  });

  // ── root再設定（ADR-0029） ──────────────────────────────────
  const reconfigurationController = useRootReconfigurationController();
  const isReconfiguring = startupState === "reconfiguring";
  useEffect(() => {
    reconfigurationController.observeStartupState(isReconfiguring);
  }, [reconfigurationController, isReconfiguring]);

  // 202応答をsettingsキャッシュへ即時反映する。
  const applyRootReconfigurationState = useCallback(
    (state: RootReconfigurationState) => {
      queryClient.setQueryData(SETTINGS_QUERY_KEYS.all(), (prev: Settings | undefined) =>
        prev ? { ...prev, rootReconfiguration: state } : prev,
      );
    },
    [queryClient],
  );

  const startReconfiguration = useCallback(
    async (path: string): Promise<void> => {
      await runStartRootReconfiguration(path, {
        startRootReconfiguration,
        persistFinalResume: player.flushCurrentResume,
        performEntryReset: reconfigurationController.enter,
        applyRootReconfigurationState,
        invalidateSettings: () =>
          queryClient.invalidateQueries({ queryKey: SETTINGS_QUERY_KEYS.all() }),
      });
    },
    [applyRootReconfigurationState, reconfigurationController, player, queryClient],
  );

  const handleChangeFolder = useCallback(
    (path: string) => startReconfiguration(path),
    [startReconfiguration],
  );

  const handleExport = useDownloadLibraryExport();

  const handleOpenScanProblemInFiles = useCallback(
    (path: WorkspacePath) => {
      openPathInFiles({ path });
      setActiveModal(null);
    },
    [openPathInFiles, setActiveModal],
  );

  const handleOpenScanWorkPage = useCallback(
    (workId: string) => {
      openWorkPage(workId);
      setActiveModal(null);
    },
    [openWorkPage, setActiveModal],
  );

  if (startupState === "loading") {
    return (
      <MotionConfig reducedMotion="user">
        <div className="flex h-screen w-full items-center justify-center bg-paper-0">
          <span className="font-jp text-[13px] text-ink-4">読み込み中...</span>
        </div>
      </MotionConfig>
    );
  }

  if (startupState === "error") {
    return (
      <MotionConfig reducedMotion="user">
        <StartupErrorScreen
          error={settingsQuery.error ?? lastStartupError}
          onRetry={() => {
            void settingsQuery.refetch();
          }}
          isRetrying={settingsQuery.isFetching}
        />
      </MotionConfig>
    );
  }

  if (startupState === "setup-required") {
    return (
      <MotionConfig reducedMotion="user">
        <RootConfigurationScreen
          state={{ status: "idle", completedAt: null }}
          onSubmit={startReconfiguration}
        />
      </MotionConfig>
    );
  }

  if (
    startupState === "reconfiguring" &&
    settings &&
    settings.rootReconfiguration.status !== "idle"
  ) {
    return (
      <MotionConfig reducedMotion="user">
        <ReconfigurationEntryEffect controller={reconfigurationController} />
        <RootConfigurationScreen
          state={settings.rootReconfiguration}
          onSubmit={startReconfiguration}
        />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <LibraryNavigationProvider>
        <WorkBulkActionsProvider>
          <AppShell
            topBar={<TopBar />}
            addressBar={<AddressBar />}
            sidebar={
              <SidebarShell label={LIBRARY_ROOT_LABEL} footer={<LibrarySidebarStats />}>
                <LibrarySidebarSection />
              </SidebarShell>
            }
            body={<AppBody />}
            layer={<FocusMode />}
            transportBar={<PlayerDock />}
            overlays={
              <>
                <PlayerRuntime />
                <ReconfigurationReadyEffect controller={reconfigurationController} />
                <AppModals
                  lastScanTime={settings?.lastScanTime ?? null}
                  onChangeFolder={handleChangeFolder}
                  onExport={handleExport}
                  onOpenFiles={handleOpenScanProblemInFiles}
                  onOpenWorkPage={handleOpenScanWorkPage}
                />
                <SmartFolderDialogHost />
                <GlobalToast />
              </>
            }
          />
        </WorkBulkActionsProvider>
      </LibraryNavigationProvider>
    </MotionConfig>
  );
}

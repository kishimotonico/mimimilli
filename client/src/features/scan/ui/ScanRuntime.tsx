import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useStore } from "jotai";
import { useEffect } from "react";
import { SETTINGS_QUERY_KEYS } from "../../../entities/settings/queryKeys";
import { SCAN_QUERY_KEYS } from "../api";
import { refreshScanCandidatesQuietly } from "../../../entities/scan/scanCandidatesCache";
import { updateCachesAfterLibraryScan } from "../../../entities/work/model/workCacheUpdates";
import { activeModalAtom } from "../../../shared/model/activeModalAtom";
import { scanRecordQueryOptions } from "../../../entities/scan/queryOptions";
import { scanNewCountQueryOptions } from "../../../entities/work/scanNewCountQueryOptions";
import { composeScanChanges, scanChangesKeys, scanChangesMessage } from "../model/scanChanges";
import { nextSeen, scanEntrySeenAtom } from "../model/scanEntrySeen";
import { SCAN_FAILED_FALLBACK_REASON } from "../model/scanStatusView";
import { scanModalOpenAtom, scanResultsRefreshedAtom } from "../../../entities/scan/model/atoms";
import { useScanJobState, useScanJobStore } from "../../../entities/scan/useScanJob";
import ScanEntrySeenRecorder from "./ScanEntrySeenRecorder";
import { useToast } from "../../../shared/ui/useToast";

// スキャンジョブ（scanJobStore）の終端・開始イベントとエラー状態を、トースト・キャッシュ更新へつなぐ。
export default function ScanRuntime() {
  const queryClient = useQueryClient();
  const jotaiStore = useStore();
  const scanJob = useScanJobStore();
  // dismiss()は発行元（useToastの呼び出し）単位でしか効かない。ジョブの終端（中止・完了は通知、失敗はエラー）と、
  // 接続エラーの状態を分ける。
  const jobToast = useToast();
  const connectionToast = useToast();
  const error = useScanJobState((state) => state.error);
  const modalOpen = useAtomValue(scanModalOpenAtom);

  useEffect(
    () =>
      scanJob.subscribeEvents((event) => {
        if (event.type === "started") {
          connectionToast.dismiss();
          jobToast.dismiss();
          return;
        }
        const job = event.job;
        // モーダルが開いている間は、終端の種別をサイドバーの状態欄が知らせる。
        const scanModalOpen = () => jotaiStore.get(scanModalOpenAtom);
        const openModal = () => jotaiStore.set(activeModalAtom, { kind: "scan" });
        // started を経ない終端（既に実行中のジョブへの合流、再接続）でも、前の終端のトーストを残さない
        connectionToast.dismiss();
        jobToast.dismiss();
        if (job.status === "cancelled") {
          if (!scanModalOpen()) {
            jobToast.show({
              message: "スキャンを中止しました",
              variant: "info",
              actionLabel: "開く",
              onAction: openModal,
            });
          }
          return;
        }
        if (job.status === "failed") {
          if (!scanModalOpen()) {
            jobToast.show({
              message: `スキャンできませんでした（${job.error ?? SCAN_FAILED_FALLBACK_REASON}）`,
              variant: "error",
              actionLabel: "開く",
              onAction: openModal,
            });
          }
          return;
        }
        if (job.status !== "completed") return;
        queryClient.invalidateQueries({ queryKey: SETTINGS_QUERY_KEYS.all() });
        const openedAtFinish = scanModalOpen();
        void (async () => {
          await updateCachesAfterLibraryScan(queryClient);
          const changes = await Promise.all([
            queryClient.fetchQuery({
              ...scanRecordQueryOptions,
              staleTime: Number.POSITIVE_INFINITY,
            }),
            queryClient.fetchQuery({
              ...scanNewCountQueryOptions,
              staleTime: Number.POSITIVE_INFINITY,
            }),
          ])
            .then(([record, newCount]) => composeScanChanges(record, newCount))
            .catch(() => null);
          jotaiStore.set(scanResultsRefreshedAtom, (count) => count + 1);
          // 終端を見ていたあいだに開いて閉じたときも、見た扱いにする。
          if (changes && (openedAtFinish || scanModalOpen())) {
            jotaiStore.set(scanEntrySeenAtom, (seen) =>
              nextSeen(seen, {
                candidates: null,
                needsAttention: null,
                changes: scanChangesKeys(changes),
              }),
            );
          }
          if (openedAtFinish || scanModalOpen()) return;
          if (scanJob.getState().job?.id !== job.id) return;
          jobToast.show({
            message: changes ? scanChangesMessage(changes) : "スキャン完了",
            variant: "success",
            actionLabel: "開く",
            onAction: openModal,
          });
        })();
      }),
    [connectionToast, jobToast, jotaiStore, queryClient, scanJob],
  );

  // 候補は明示的な取得でしか更新されないため、アプリ起動時に一度取得して未登録バッジを揃える。
  // 失敗は候補クエリのエラー状態に残り、未登録タブが読み込み失敗として再試行つきで出す。
  useEffect(() => {
    if (queryClient.getQueryData(SCAN_QUERY_KEYS.candidates()) !== undefined) return;
    void refreshScanCandidatesQuietly(queryClient);
  }, [queryClient]);

  // リロード後も実行中のジョブへ再接続する
  useEffect(() => {
    void scanJob.attach();
    return () => scanJob.reset();
  }, [scanJob]);

  useEffect(() => {
    if (!error) {
      connectionToast.dismiss();
      return;
    }
    connectionToast.show({
      message: error,
      variant: "error",
      onDismiss: () => scanJob.clearError(),
    });
  }, [error, connectionToast, scanJob]);

  return modalOpen ? <ScanEntrySeenRecorder /> : null;
}

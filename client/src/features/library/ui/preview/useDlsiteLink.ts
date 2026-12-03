import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  computeDlsiteWorkDiff,
  defaultDlsiteApplySelection,
  detectRjCode,
  pathBaseName,
  type DlsiteApplySelectionInput,
  type DlsitePreview,
  type DlsiteWorkDiff,
  type Work,
  type WorkEditSnapshot,
  type WorkProjection,
} from "@mimimilli/shared";
import { getWorkEditSnapshot } from "../../../../entities/work/api";
import {
  dlsiteApplyErrorMessage,
  dlsiteFetchErrorMessage,
  isDlsiteApplyStale,
} from "../../../../entities/work/dlsiteFetchError";
import {
  useApplyDlsiteInfoMutation,
  useEditWorkSourceMutation,
  useFetchDlsitePreviewMutation,
  useUpdateDlsiteLinkageMutation,
} from "../../../../entities/work/model/workMutations";
import { WORK_QUERY_KEYS } from "../../../../entities/work/queryKeys";
import { sourceMutationErrorMessage } from "../../../../entities/work/sourceMutation";
import { useToast } from "../../../../shared/ui/useToast";

export function initialRjCode(work: Work): string {
  if (work.dlsite.rjCode !== null) return work.dlsite.rjCode;
  return detectRjCode([pathBaseName(work.physicalPath), work.title]) ?? "";
}

function currentOf(snapshot: WorkEditSnapshot) {
  return {
    title: snapshot.title,
    tags: snapshot.tags,
    urls: snapshot.urls,
    hasCover: snapshot.coverImage !== null,
  };
}

export interface FetchedDlsite {
  rjCode: string;
  preview: DlsitePreview;
  diff: DlsiteWorkDiff;
  hasCover: boolean;
  /** 適用前の正本。元に戻すときの値 */
  before: WorkEditSnapshot;
  applyError: string | null;
  /** 取得し直さないと適用できない */
  stale: boolean;
}

const SOURCE_CONTENT_KEYS = ["title", "tags", "urls"] as const;

function sourceContentChanged(before: WorkEditSnapshot, after: WorkEditSnapshot): boolean {
  return SOURCE_CONTENT_KEYS.some(
    (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );
}

/** 作品ページの DLsite 連携（コード保存・連携しない設定・取得結果の確認と適用・元に戻す）の状態と操作 */
export function useDlsiteLink(work: Work) {
  const workId = work.id;
  const sourceQuery = useQuery({
    queryKey: WORK_QUERY_KEYS.source(workId),
    queryFn: ({ signal }) => getWorkEditSnapshot(workId, { signal }),
  });
  const snapshot = sourceQuery.data ?? null;
  const linkageMutation = useUpdateDlsiteLinkageMutation();
  const fetchPreviewMutation = useFetchDlsitePreviewMutation();
  const applyMutation = useApplyDlsiteInfoMutation();
  const editMutation = useEditWorkSourceMutation();
  const toast = useToast();
  const [rjCode, setRjCode] = useState(() => initialRjCode(work));
  const [fetched, setFetched] = useState<FetchedDlsite | null>(null);
  const [selection, setSelection] = useState<DlsiteApplySelectionInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projection, setProjection] = useState<WorkProjection | null>(null);

  const resetForm = () => {
    setRjCode(initialRjCode(work));
    setError(null);
    setProjection(null);
  };

  const run = async (operation: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await operation();
    } finally {
      setBusy(false);
    }
  };

  const saveCode = () =>
    run(async () => {
      if (!snapshot) return;
      try {
        const result = await linkageMutation.mutateAsync({
          workId,
          body: { sourceRevision: snapshot.sourceRevision, rjCode: rjCode.trim() },
        });
        setProjection(result.projection);
      } catch (cause) {
        setError(sourceMutationErrorMessage(cause, "コードを保存できませんでした"));
      }
    });

  /** 結果を出せたら true（差分があれば確認ダイアログ、なければトースト）。取得に失敗したら false */
  const fetchInfo = async (): Promise<boolean> => {
    let opened = false;
    await run(async () => {
      if (!snapshot) return;
      try {
        const code = rjCode.trim().toUpperCase();
        let current = snapshot;
        if (code !== (snapshot.dlsite.rjCode ?? "")) {
          const updated = await linkageMutation.mutateAsync({
            workId,
            body: { sourceRevision: snapshot.sourceRevision, rjCode: code },
          });
          current = updated.snapshot;
        }
        const preview = await fetchPreviewMutation.mutateAsync({ workId, rjCode: code });
        const diff = computeDlsiteWorkDiff(currentOf(current), preview.info, {
          coverCached: preview.cachedCover !== null,
        });
        if (!diff.hasChanges) {
          toast.show({ message: "DLsiteの情報は現在の内容と同じでした", variant: "info" });
          opened = true;
          return;
        }
        setSelection(defaultDlsiteApplySelection(diff));
        setFetched({
          rjCode: code,
          preview,
          diff,
          hasCover: current.coverImage !== null,
          before: current,
          applyError: null,
          stale: false,
        });
        opened = true;
      } catch (cause) {
        setError(dlsiteFetchErrorMessage(cause));
      }
    });
    return opened;
  };

  const undoApply = async (
    before: WorkEditSnapshot,
    appliedRevision: string,
    keepsCover: boolean,
  ) => {
    try {
      await editMutation.mutateAsync({
        workId,
        sourceRevision: appliedRevision,
        title: before.title,
        tags: before.tags,
        urls: before.urls,
      });
      if (keepsCover) {
        toast.show({
          message: "タイトル・タグ・関連URLを元に戻しました。カバーは元に戻りません",
          variant: "info",
        });
      }
    } catch (cause) {
      toast.error(
        sourceMutationErrorMessage(cause, "元に戻せませんでした。作品情報を読み直してください"),
      );
    }
  };

  const apply = () =>
    run(async () => {
      if (!fetched || !selection) return;
      setFetched({ ...fetched, applyError: null });
      try {
        const result = await applyMutation.mutateAsync({
          workId,
          body: {
            sourceRevision: fetched.preview.sourceRevision,
            infoRevision: fetched.preview.infoRevision,
            apply: selection,
          },
        });
        setProjection(result.projection);
        setFetched(null);
        const keepsCover = selection.cover && result.coverSkipped === null;
        const message =
          result.coverSkipped === null
            ? "DLsite情報を適用しました"
            : "DLsite情報を適用しました。カバーは適用できませんでした";
        const undoable = sourceContentChanged(fetched.before, result.snapshot);
        toast.show({
          message,
          variant: result.coverSkipped === null ? "success" : "warning",
          ...(undoable && {
            actionLabel: "元に戻す",
            onAction: () =>
              void undoApply(fetched.before, result.snapshot.sourceRevision, keepsCover),
          }),
        });
      } catch (cause) {
        const stale = isDlsiteApplyStale(cause);
        const message = dlsiteApplyErrorMessage(cause);
        setFetched((current) => current && { ...current, applyError: message, stale });
        if (stale) void sourceQuery.refetch();
      }
    });

  const toggleSkipped = () =>
    run(async () => {
      if (!snapshot) return;
      try {
        const result = await linkageMutation.mutateAsync({
          workId,
          body: {
            sourceRevision: snapshot.sourceRevision,
            skipped: snapshot.dlsite.status !== "skipped",
          },
        });
        setProjection(result.projection);
      } catch (cause) {
        setError(sourceMutationErrorMessage(cause, "連携設定を変更できませんでした"));
      }
    });

  return {
    snapshot,
    rjCode,
    setRjCode,
    fetched,
    selection,
    setSelection,
    busy,
    error,
    projection,
    setProjection,
    resetForm,
    closeDialog: () => setFetched(null),
    saveCode,
    fetchInfo,
    apply,
    toggleSkipped,
  };
}

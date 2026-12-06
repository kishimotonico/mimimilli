import { useState } from "react";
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
} from "@mimimilli/shared";
import { ApiRequestError } from "../../../../shared/api/http";
import {
  dlsiteApplyErrorMessage,
  dlsiteFetchErrorMessage,
  isDlsiteApplyStale,
} from "../../../../entities/work/dlsiteFetchError";
import {
  useApplyDlsiteInfoMutation,
  useFetchDlsitePreviewMutation,
  usePatchWorkSourceMutation,
  useUpdateDlsiteLinkageMutation,
} from "../../../../entities/work/model/workMutations";
import { sourceMutationErrorMessage } from "../../../../entities/work/sourceMutation";
import { useToast } from "../../../../shared/ui/useToast";
import { coverSkipMessage } from "../../../../entities/dlsite/coverSkip";
import {
  BACKGROUND_VIEWS,
  SAVING_BUSY_MESSAGE,
  sourceSaveErrorMessage,
  type CommandResult,
  type WorkPageEditor,
} from "./useWorkPageEditor";
import type { SaveResult } from "../../../../widgets/work-detail/ui/WorkTags";

const DLSITE_UNDO_LOST_MESSAGE =
  "DLsite情報の適用のあとに作品データが変わったため元に戻せませんでした。";

export type DlsiteLinkEditor = Pick<
  WorkPageEditor,
  | "snapshot"
  | "blockedMessage"
  | "canEditSource"
  | "isSaving"
  | "runCommand"
  | "noteProjection"
  | "offerUndo"
  | "latestSnapshot"
  | "reloadSnapshot"
>;

type RjCodeSource = Pick<WorkEditSnapshot, "title" | "physicalPath"> & {
  dlsite: Pick<WorkEditSnapshot["dlsite"], "rjCode">;
};

/** 入力の初期値。連携の操作と同じ基準になるよう、読めていれば source snapshot から作る */
function initialRjCode(source: RjCodeSource): string {
  if (source.dlsite.rjCode !== null) return source.dlsite.rjCode;
  return detectRjCode([pathBaseName(source.physicalPath), source.title]) ?? "";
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

function failureMessage(result: Exclude<CommandResult<unknown>, { status: "done" }>): string {
  return result.status === "busy" ? SAVING_BUSY_MESSAGE : result.message;
}

/**
 * 作品ページの DLsite 連携（コード保存・連携しない設定・取得結果の確認と適用・元に戻す）。
 * 基準の snapshot・保存の直列化・反映待ちの案内・元に戻すは作品ページの編集（useWorkPageEditor）と共有する
 */
export function useDlsiteLink(work: Work, editor: DlsiteLinkEditor) {
  const workId = work.id;
  const linkageMutation = useUpdateDlsiteLinkageMutation(BACKGROUND_VIEWS);
  const fetchPreviewMutation = useFetchDlsitePreviewMutation();
  const applyMutation = useApplyDlsiteInfoMutation(BACKGROUND_VIEWS);
  const patchMutation = usePatchWorkSourceMutation(BACKGROUND_VIEWS);
  const toast = useToast();
  const [rjCode, setRjCode] = useState(() => initialRjCode(editor.latestSnapshot() ?? work));
  const [fetched, setFetched] = useState<FetchedDlsite | null>(null);
  const [selection, setSelection] = useState<DlsiteApplySelectionInput | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setRjCode(initialRjCode(editor.latestSnapshot() ?? work));
    setError(null);
  };

  const updateLinkage = async (
    body: { rjCode: string } | { skipped: boolean },
    fallback: string,
  ) => {
    const base = editor.latestSnapshot();
    if (!base) return;
    setError(null);
    const result = await editor.runCommand(
      () =>
        linkageMutation.mutateAsync({
          workId,
          body: { sourceRevision: base.sourceRevision, ...body },
        }),
      { describe: (cause) => sourceSaveErrorMessage(cause, fallback) },
    );
    if (result.status === "done") editor.noteProjection(result.value.projection);
    else if (result.status !== "blocked") setError(failureMessage(result));
  };

  const saveCode = () => updateLinkage({ rjCode: rjCode.trim() }, "コードを保存できませんでした");

  const toggleSkipped = () => {
    const base = editor.latestSnapshot();
    if (!base) return Promise.resolve();
    return updateLinkage(
      { skipped: base.dlsite.status !== "skipped" },
      "連携設定を変更できませんでした",
    );
  };

  /**
   * 結果を出せたら true（差分があれば確認ダイアログ、なければトースト）。出せなければ false で、
   * 理由は reportError へ渡す（既定はポップオーバーのエラー）
   */
  const fetchInfo = async (reportError: (message: string) => void = setError): Promise<boolean> => {
    const base = editor.latestSnapshot();
    if (!base) return false;
    setError(null);
    const code = rjCode.trim().toUpperCase();
    const result = await editor.runCommand(
      async () => {
        let current = base;
        if (code !== (current.dlsite.rjCode ?? "")) {
          const updated = await linkageMutation.mutateAsync({
            workId,
            body: { sourceRevision: current.sourceRevision, rjCode: code },
          });
          editor.noteProjection(updated.projection);
          current = updated.snapshot;
        }
        const preview = await fetchPreviewMutation.mutateAsync({ workId, rjCode: code });
        // 取得で正本の版が進んでいたら、差分と元に戻す値をその版から作り直す
        if (preview.sourceRevision !== current.sourceRevision) {
          current = await editor.reloadSnapshot();
        }
        return { preview, current };
      },
      { describe: dlsiteFetchErrorMessage },
    );
    if (result.status !== "done") {
      if (result.status !== "blocked") reportError(failureMessage(result));
      return false;
    }
    const { preview, current } = result.value;
    const currentValues = currentOf(current);
    const diff = computeDlsiteWorkDiff(currentValues, preview.info, {
      coverCached: preview.cachedCover !== null,
    });
    if (!diff.hasChanges) {
      setFetched(null);
      const coverMissed =
        !currentValues.hasCover &&
        diff.cover.kind === "unavailable" &&
        diff.cover.reason === "cover_not_cached";
      toast.show(
        coverMissed
          ? {
              message:
                "DLsiteの情報は現在の内容と同じでした。カバー画像を取得できなかったため、カバーは付けられませんでした",
              variant: "warning",
            }
          : { message: "DLsiteの情報は現在の内容と同じでした", variant: "info" },
      );
      return true;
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
    return true;
  };

  const undoApply = async (
    before: WorkEditSnapshot,
    appliedRevision: string,
    keepsCover: boolean,
  ): Promise<SaveResult> => {
    const result = await editor.runCommand(
      () =>
        patchMutation.mutateAsync({
          workId,
          sourceRevision: appliedRevision,
          title: before.title,
          tags: before.tags,
          urls: before.urls,
        }),
      {
        describe: (cause) =>
          cause instanceof ApiRequestError && cause.code === "source_changed"
            ? DLSITE_UNDO_LOST_MESSAGE
            : sourceMutationErrorMessage(cause, "DLsite情報の適用を元に戻せませんでした"),
      },
    );
    if (result.status !== "done") return result;
    editor.noteProjection(result.value.projection);
    if (keepsCover) {
      toast.show({
        message: "タイトル・タグ・関連URLを元に戻しました。カバーは元に戻りません",
        variant: "info",
      });
    }
    return { status: "saved" };
  };

  const apply = async () => {
    if (!fetched || !selection) return;
    setFetched({ ...fetched, applyError: null });
    const result = await editor.runCommand(
      () =>
        applyMutation.mutateAsync({
          workId,
          body: {
            sourceRevision: fetched.preview.sourceRevision,
            infoRevision: fetched.preview.infoRevision,
            apply: selection,
          },
        }),
      { describe: dlsiteApplyErrorMessage, isConflict: isDlsiteApplyStale },
    );
    if (result.status !== "done") {
      const stale = result.status === "failed" && result.conflict;
      setFetched((current) => current && { ...current, applyError: failureMessage(result), stale });
      return;
    }
    const applied = result.value;
    editor.noteProjection(applied.projection);
    setFetched(null);
    const { coverSkipped } = applied;
    const coverApplied = coverSkipped === null;
    const message =
      coverSkipped === null
        ? "DLsite情報を適用しました"
        : `DLsite情報を適用しました。${coverSkipMessage(coverSkipped)}`;
    const variant = coverApplied ? "success" : "warning";
    if (!sourceContentChanged(fetched.before, applied.snapshot)) {
      toast.show({ message, variant });
      return;
    }
    const keepsCover = selection.cover && coverApplied;
    editor.offerUndo(
      message,
      () => undoApply(fetched.before, applied.snapshot.sourceRevision, keepsCover),
      variant,
    );
  };

  return {
    rjCode,
    setRjCode,
    fetched,
    selection,
    setSelection,
    error,
    resetForm,
    closeDialog: () => setFetched(null),
    saveCode,
    fetchInfo: () => fetchInfo(),
    /** 差分ダイアログから取得し直す。失敗はダイアログのエラー欄に出す */
    refetchInfo: () => {
      setFetched((current) => current && { ...current, applyError: null });
      return fetchInfo((message) =>
        setFetched((current) => current && { ...current, applyError: message }),
      );
    },
    apply,
    toggleSkipped,
  };
}

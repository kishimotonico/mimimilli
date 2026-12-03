import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  normalizeTag,
  tagEquals,
  type NormalizedTag,
  type UrlEntry,
  type Work,
  type WorkEditSnapshot,
  type WorkProjection,
  type WorkSourceMutationResult,
} from "@mimimilli/shared";
import { ApiRequestError } from "../../../../shared/api/http";
import { useToast } from "../../../../shared/ui/useToast";
import { getWorkEditSnapshot } from "../../../../entities/work/api";
import { WORK_QUERY_KEYS } from "../../../../entities/work/queryKeys";
import { sourceMutationErrorMessage } from "../../../../entities/work/sourceMutation";
import {
  useAddWorkTagMutation,
  usePatchWorkSourceMutation,
  useRemoveWorkTagMutation,
} from "../../../../entities/work/model/workMutations";
import { allTagsQueryOptions } from "../../../../entities/tag/allTagsQueryOptions";
import { isProtectedTag } from "../../../../entities/tag/isProtectedTag";
import { useTagPrefixes } from "../../../../entities/tag/useTagPrefixes";
import {
  applyUrlOperation,
  revertUrlOperation,
  tagOperationMessage,
  TITLE_CHANGED_MESSAGE,
  urlOperationMessage,
  type UrlOperation,
} from "../../model/workInlineEdit";
import { sourceCommandBlockMessage } from "./WorkSourcePatchBlockedNotice";

export const SOURCE_CHANGED_MESSAGE =
  "作品データが他で更新されました。最新の内容を読み込んだので、もう一度保存してください。";
export const SAVING_BUSY_MESSAGE = "ほかの変更を保存中です。終わってからもう一度保存してください。";
const SOURCE_UNREADABLE_MESSAGE = "作品情報を読み込めないため編集できません。";
const URL_UNDO_LOST_MESSAGE = "関連URLが他で変更されたため元に戻せませんでした。";
const TITLE_UNDO_LOST_MESSAGE = "タイトルが他で変更されたため元に戻せませんでした。";

/**
 * 保存の結果。busy は別の保存中で受け付けなかった、blocked は正本が読めず編集を止めた。
 * failed の conflict は、基準にした値が他で変わっていた（409 や、取り消す相手が見つからない）
 */
export type SaveResult =
  | { status: "saved" }
  | { status: "busy" }
  | { status: "blocked" }
  | { status: "failed"; message: string; conflict: boolean };

const conflicted = (message: string): SaveResult => ({ status: "failed", message, conflict: true });

export interface WorkTagsEditing {
  canEdit: boolean;
  /** 保存中。入口は押せない見た目にし、フォーカスは残す */
  isSaving: boolean;
  suggestions: string[];
  confirmingRemoveTag: NormalizedTag | null;
  addTag: (raw: string) => Promise<SaveResult>;
  /** 保護タグなら確認待ちにして null を返す（外すのは confirmRemoveTag） */
  requestRemoveTag: (tag: NormalizedTag) => Promise<SaveResult | null>;
  confirmRemoveTag: () => Promise<SaveResult>;
  cancelRemoveTag: () => void;
}

export interface WorkPageEditor {
  snapshot: WorkEditSnapshot | null;
  /** 編集を止めている理由。null なら編集できる */
  blockedMessage: string | null;
  /** タイトル・関連URLを編集できる（基準の snapshot があり、止まっていない） */
  canEditSource: boolean;
  /** 保存中。入口は押せない見た目にし、フォーカスは残す */
  isSaving: boolean;
  /** 最後の保存が一覧へ反映待ちのとき */
  projection: WorkProjection | null;
  urls: UrlEntry[];
  tags: WorkTagsEditing;
  saveTitle: (title: string) => Promise<SaveResult>;
  saveUrl: (op: UrlOperation) => Promise<SaveResult>;
  setProjection: (projection: WorkProjection | null) => void;
}

/**
 * 作品ページのその場の編集。タイトル・関連URLは同じ source 読取りの値と revision を基準に PATCH し、
 * タグは意図コマンドで送る（ADR-0025）。保存は1操作ずつで、成功するとトーストの「元に戻す」で
 * 直前の1操作を、押した時点の snapshot を基準に取り消す（ADR-0044）。
 */
export function useWorkPageEditor(work: Work): WorkPageEditor {
  const queryClient = useQueryClient();
  const sourceKey = WORK_QUERY_KEYS.source(work.id);
  const sourceQuery = useQuery({
    queryKey: sourceKey,
    queryFn: ({ signal }) => getWorkEditSnapshot(work.id, { signal }),
    // 同じ値を読み直したときも、保存で止めた編集を解くために描き直す
    notifyOnChangeProps: ["data", "error", "dataUpdatedAt"],
  });
  const tagsQuery = useQuery(allTagsQueryOptions);
  const { tagPrefixes } = useTagPrefixes();
  const patchMutation = usePatchWorkSourceMutation();
  const addTagMutation = useAddWorkTagMutation();
  const removeTagMutation = useRemoveWorkTagMutation();
  const toast = useToast();
  const busyRef = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  /** 保存が parse_error・conflict で止まった。止めた時点より後に source を読めたら解く */
  const [saveBlock, setSaveBlock] = useState<{ message: string; readCount: number } | null>(null);
  const [projection, setProjection] = useState<WorkProjection | null>(null);
  const [confirmingRemoveTag, setConfirmingRemoveTag] = useState<NormalizedTag | null>(null);

  const snapshot = sourceQuery.data ?? null;
  const sourceReadCount = () => queryClient.getQueryState(sourceKey)?.dataUpdateCount ?? 0;
  const readBlock = sourceQuery.error
    ? (sourceCommandBlockMessage(sourceQuery.error) ?? SOURCE_UNREADABLE_MESSAGE)
    : null;
  const blockedMessage =
    readBlock ?? (saveBlock && sourceReadCount() <= saveBlock.readCount ? saveBlock.message : null);
  const canEditSource = snapshot !== null && blockedMessage === null;

  const latestSnapshot = () => queryClient.getQueryData<WorkEditSnapshot>(sourceKey) ?? null;
  const refetchSource = () => void sourceQuery.refetch();

  async function run(
    perform: () => Promise<WorkSourceMutationResult>,
    fallback: string,
  ): Promise<SaveResult> {
    if (busyRef.current) return { status: "busy" };
    busyRef.current = true;
    setIsSaving(true);
    try {
      const result = await perform();
      setProjection(result.projection.status === "pending" ? result.projection : null);
      return { status: "saved" };
    } catch (cause) {
      const block = sourceCommandBlockMessage(cause);
      if (block) setSaveBlock({ message: block, readCount: sourceReadCount() });
      refetchSource();
      if (block) return { status: "blocked" };
      if (cause instanceof ApiRequestError && cause.code === "source_changed") {
        return conflicted(SOURCE_CHANGED_MESSAGE);
      }
      return {
        status: "failed",
        message: sourceMutationErrorMessage(cause, fallback),
        conflict: false,
      };
    } finally {
      busyRef.current = false;
      setIsSaving(false);
    }
  }

  function patchSource(
    fields: { title?: string; urls?: UrlEntry[] },
    fallback: string,
  ): Promise<SaveResult> {
    const base = latestSnapshot();
    if (!base) {
      return Promise.resolve({
        status: "failed",
        message: SOURCE_UNREADABLE_MESSAGE,
        conflict: false,
      });
    }
    return run(
      () =>
        patchMutation.mutateAsync({
          workId: work.id,
          sourceRevision: base.sourceRevision,
          ...fields,
        }),
      fallback,
    );
  }

  function offerUndo(message: string, undo: () => Promise<SaveResult>) {
    toast.show({
      message,
      variant: "success",
      actionLabel: "元に戻す",
      onAction: () => {
        void undo().then((result) => {
          if (result.status === "saved" || result.status === "blocked") return;
          if (result.status === "failed") toast.error(result.message);
          // 他で変わっていて戻せないものは、押し直しても戻せないので出し直さない
          if (result.status === "failed" && result.conflict) return;
          offerUndo(message, undo);
        });
      },
    });
  }

  function report(result: SaveResult) {
    if (result.status === "failed") toast.error(result.message);
  }

  const addTagCommand = (tag: NormalizedTag) =>
    run(() => addTagMutation.mutateAsync({ workId: work.id, tag }), "タグを保存できませんでした。");
  const removeTagCommand = (tag: NormalizedTag) =>
    run(() => removeTagMutation.mutateAsync({ workId: work.id, tag }), "タグを外せませんでした。");

  const addTag = async (raw: string): Promise<SaveResult> => {
    const tag = normalizeTag(raw);
    if (!tag || work.tags.some((existing) => tagEquals(existing, tag))) return { status: "saved" };
    const result = await addTagCommand(tag);
    if (result.status === "saved") {
      offerUndo(tagOperationMessage(tag, "add"), () => removeTagCommand(tag));
    }
    report(result);
    return result;
  };

  const removeTag = async (tag: NormalizedTag): Promise<SaveResult> => {
    const result = await removeTagCommand(tag);
    if (result.status === "saved") {
      offerUndo(tagOperationMessage(tag, "remove"), () => addTagCommand(tag));
    }
    report(result);
    return result;
  };

  const saveTitle = async (title: string): Promise<SaveResult> => {
    const before = latestSnapshot()?.title;
    const result = await patchSource({ title }, "タイトルを保存できませんでした。");
    if (result.status === "saved" && before !== undefined) {
      offerUndo(TITLE_CHANGED_MESSAGE, () => {
        if (latestSnapshot()?.title !== title) {
          return Promise.resolve(conflicted(TITLE_UNDO_LOST_MESSAGE));
        }
        return patchSource({ title: before }, "タイトルを元に戻せませんでした。");
      });
    }
    return result;
  };

  const saveUrl = async (op: UrlOperation): Promise<SaveResult> => {
    const base = latestSnapshot();
    const next = base ? applyUrlOperation(base.urls, op) : null;
    const result: SaveResult = next
      ? await patchSource({ urls: next }, "関連URLを保存できませんでした。")
      : conflicted(SOURCE_CHANGED_MESSAGE);
    if (!next) refetchSource();
    // 削除は入力欄を持たないので、失敗はトーストで知らせる
    if (op.kind === "remove") report(result);
    if (result.status === "saved") {
      offerUndo(urlOperationMessage(op), () => {
        const current = latestSnapshot();
        const reverted = current ? revertUrlOperation(current.urls, op) : null;
        if (!reverted) return Promise.resolve(conflicted(URL_UNDO_LOST_MESSAGE));
        return patchSource({ urls: reverted }, "関連URLを元に戻せませんでした。");
      });
    }
    return result;
  };

  return {
    snapshot,
    blockedMessage,
    canEditSource,
    isSaving,
    projection,
    urls: snapshot?.urls ?? work.urls,
    saveTitle,
    saveUrl,
    setProjection,
    tags: {
      canEdit: blockedMessage === null,
      isSaving,
      suggestions: [...new Set(tagsQuery.data ?? [])],
      confirmingRemoveTag,
      addTag,
      requestRemoveTag: async (tag) => {
        if (isProtectedTag(tag, tagPrefixes)) {
          setConfirmingRemoveTag(tag);
          return null;
        }
        return removeTag(tag);
      },
      confirmRemoveTag: async () => {
        const tag = confirmingRemoveTag;
        setConfirmingRemoveTag(null);
        return tag ? removeTag(tag) : { status: "saved" };
      },
      cancelRemoveTag: () => setConfirmingRemoveTag(null),
    },
  };
}

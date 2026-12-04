import { useEffect, useRef, useState } from "react";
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
  reinsertTag,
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
/** 保存のロックは正本の書き込みまで。一覧などの取り直しは待たない */
export const BACKGROUND_VIEWS = { awaitViews: false } as const;
const URL_UNDO_LOST_MESSAGE = "関連URLが他で変更されたため元に戻せませんでした。";
const urlLostMessage = (op: UrlOperation) =>
  `関連URLが他で変更されたため${op.kind === "remove" ? "削除" : "保存"}できませんでした。`;
const TITLE_UNDO_LOST_MESSAGE = "タイトルが他で変更されたため元に戻せませんでした。";
const TAG_UNDO_LOST_MESSAGE = "タグが他で変更されたため元に戻せませんでした。";

/**
 * 保存の結果。busy は別の保存中で受け付けなかった、blocked は正本が読めず編集を止めた。
 * failed の conflict は、基準にした値が他で変わっていた（409 や、取り消す相手が見つからない）。
 * lost は、編集していた対象そのものが他で変わっていて、入力を残しても保存し直せない
 */
export type SaveResult =
  | { status: "saved" }
  | { status: "busy" }
  | { status: "blocked"; message: string }
  | { status: "failed"; message: string; conflict: boolean; lost?: boolean };

/** runCommand の結果。done は送った操作の戻り値を持つ */
export type CommandResult<T> =
  | { status: "done"; value: T }
  | Exclude<SaveResult, { status: "saved" }>;

interface CommandErrorOptions {
  describe: (cause: unknown) => string;
  /** 基準が古くて通らなかった失敗。既定は 409 source_changed */
  isConflict?: (cause: unknown) => boolean;
}

interface PatchFields {
  title?: string;
  tags?: NormalizedTag[];
  urls?: UrlEntry[];
}

export const conflicted = (message: string) =>
  ({ status: "failed", message, conflict: true }) as const;

const isSourceChanged = (cause: unknown) =>
  cause instanceof ApiRequestError && cause.code === "source_changed";

/** 正本を書き換える操作の失敗の文言。409 は取り直したことを伝える */
export function sourceSaveErrorMessage(cause: unknown, fallback: string): string {
  return isSourceChanged(cause)
    ? SOURCE_CHANGED_MESSAGE
    : sourceMutationErrorMessage(cause, fallback);
}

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
  /** openedTitle は入力を開いたときのタイトル。今の source と違えば保存せず競合で返す */
  saveTitle: (title: string, openedTitle: string) => Promise<SaveResult>;
  saveUrl: (op: UrlOperation) => Promise<SaveResult>;
  /** 一覧への反映待ちなら案内を出し、反映済みなら消す */
  noteProjection: (projection: WorkProjection) => void;
  /**
   * 作品ページの他の保存と1本に直列化して送る。失敗すると source を取り直し、
   * parse_error・conflict なら編集を止める
   */
  runCommand: <T>(
    perform: () => Promise<T>,
    errors: CommandErrorOptions,
  ) => Promise<CommandResult<T>>;
  /** 保存の成功を「元に戻す」付きのトーストで出す。他で変わって戻せない失敗では出し直さない。作品ページを離れたあとは出さない */
  offerUndo: (
    message: string,
    undo: () => Promise<SaveResult>,
    variant?: "success" | "warning",
  ) => void;
  /** 作品ページが表示中か。保存の完了が画面を離れたあとに届くことがある */
  isMounted: () => boolean;
  /** エラーのトースト。離れたあとに出すものは、画面を離れても残す */
  showError: (message: string) => void;
  /** 画面を離れたあとなら、失敗をトーストで伝えて true を返す。入力欄への反映は要らない */
  reportIfLeft: (result: SaveResult) => boolean;
  latestSnapshot: () => WorkEditSnapshot | null;
  /** source を読み直す。読めなければ投げる */
  reloadSnapshot: () => Promise<WorkEditSnapshot>;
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
  const patchMutation = usePatchWorkSourceMutation(BACKGROUND_VIEWS);
  const addTagMutation = useAddWorkTagMutation(BACKGROUND_VIEWS);
  const removeTagMutation = useRemoveWorkTagMutation(BACKGROUND_VIEWS);
  const toast = useToast();
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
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
  const refetchSource = () => sourceQuery.refetch();
  const reloadSnapshot = async () => {
    const result = await sourceQuery.refetch({ throwOnError: true });
    return result.data!;
  };
  const noteProjection = (next: WorkProjection) =>
    setProjection(next.status === "pending" ? next : null);

  async function runCommand<T>(
    perform: () => Promise<T>,
    { describe, isConflict = isSourceChanged }: CommandErrorOptions,
  ): Promise<CommandResult<T>> {
    if (busyRef.current) return { status: "busy" };
    busyRef.current = true;
    setIsSaving(true);
    try {
      return { status: "done", value: await perform() };
    } catch (cause) {
      const block = sourceCommandBlockMessage(cause);
      if (block) setSaveBlock({ message: block, readCount: sourceReadCount() });
      void refetchSource();
      if (block) return { status: "blocked", message: block };
      return { status: "failed", message: describe(cause), conflict: isConflict(cause) };
    } finally {
      busyRef.current = false;
      setIsSaving(false);
    }
  }

  async function run(
    perform: () => Promise<WorkSourceMutationResult>,
    fallback: string,
  ): Promise<SaveResult> {
    const result = await runCommand(perform, {
      describe: (cause) => sourceSaveErrorMessage(cause, fallback),
    });
    if (result.status !== "done") return result;
    noteProjection(result.value.projection);
    return { status: "saved" };
  }

  function patchSource(fields: PatchFields, fallback: string): Promise<SaveResult> {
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

  /** 元に戻す。送る直前に正本を読み直し、build が null（取り消す相手が他で変わった）なら競合にする */
  async function undoPatch(
    build: (current: WorkEditSnapshot) => PatchFields | null,
    fallback: string,
    lostMessage: string,
  ): Promise<SaveResult> {
    const result = await runCommand(
      async () => {
        const current = await reloadSnapshot();
        const fields = build(current);
        if (!fields) return null;
        return patchMutation.mutateAsync({
          workId: work.id,
          sourceRevision: current.sourceRevision,
          ...fields,
        });
      },
      { describe: (cause) => sourceSaveErrorMessage(cause, fallback) },
    );
    if (result.status !== "done") return result;
    if (!result.value) return conflicted(lostMessage);
    noteProjection(result.value.projection);
    return { status: "saved" };
  }

  const isMounted = () => mountedRef.current;
  const showError = (message: string) =>
    toast.show({ message, variant: "error", dismissOnUnmount: mountedRef.current });

  function offerUndo(
    message: string,
    undo: () => Promise<SaveResult>,
    variant: "success" | "warning" = "success",
  ) {
    if (!mountedRef.current) return;
    toast.show({
      message,
      variant,
      actionLabel: "元に戻す",
      onAction: () => {
        void undo().then((result) => {
          if (result.status === "saved") return;
          if (result.status === "blocked") {
            report(result);
            return;
          }
          if (result.status === "failed") showError(result.message);
          if (result.status === "busy") showError(SAVING_BUSY_MESSAGE);
          // 他で変わっていて戻せないものは、押し直しても戻せないので出し直さない
          if (result.status === "failed" && result.conflict) return;
          offerUndo(message, undo, variant);
        });
      },
    });
  }

  /** 失敗をトーストで伝える。編集を止めた理由（blocked）は表示中なら通知欄に出るので、離れたあとだけ出す */
  function report(result: SaveResult) {
    if (result.status === "failed") showError(result.message);
    if (result.status === "blocked" && !mountedRef.current) showError(result.message);
    if (result.status === "busy" && !mountedRef.current) showError(SAVING_BUSY_MESSAGE);
  }

  function reportIfLeft(result: SaveResult): boolean {
    if (mountedRef.current) return false;
    report(result);
    return true;
  }

  /**
   * タグを足す・外す。送る直前に source を読み直し、変化しない（既にある・もう無い）なら送らない。
   * changed が false のときは何もしていないので、「元に戻す」の対象にしない
   */
  async function tagCommand(
    tag: NormalizedTag,
    kind: "add" | "remove",
  ): Promise<{ result: SaveResult; changed: boolean; tagsBefore: NormalizedTag[] }> {
    let tagsBefore: NormalizedTag[] = [];
    const result = await runCommand(
      async () => {
        const base = await reloadSnapshot();
        tagsBefore = base.tags;
        const present = base.tags.some((existing) => tagEquals(existing, tag));
        if (present === (kind === "add")) return null;
        const mutation = kind === "add" ? addTagMutation : removeTagMutation;
        return mutation.mutateAsync({ workId: work.id, tag });
      },
      {
        describe: (cause) =>
          sourceSaveErrorMessage(
            cause,
            kind === "add" ? "タグを保存できませんでした。" : "タグを外せませんでした。",
          ),
      },
    );
    if (result.status !== "done") return { result, changed: false, tagsBefore };
    if (result.value) noteProjection(result.value.projection);
    return { result: { status: "saved" }, changed: result.value !== null, tagsBefore };
  }

  /** 足したタグの取り消し。もう無いなら競合 */
  async function undoAddedTag(tag: NormalizedTag): Promise<SaveResult> {
    const { result, changed } = await tagCommand(tag, "remove");
    if (result.status === "saved" && !changed) return conflicted(TAG_UNDO_LOST_MESSAGE);
    return result;
  }

  /** 外したタグの取り消し。元の位置へ差し込み、付け直されていたら競合 */
  const undoRemovedTag = (tag: NormalizedTag, original: NormalizedTag[]) =>
    undoPatch(
      (current) =>
        current.tags.some((existing) => tagEquals(existing, tag))
          ? null
          : { tags: reinsertTag(current.tags, tag, original) },
      "タグを保存できませんでした。",
      TAG_UNDO_LOST_MESSAGE,
    );

  const changeTag = async (tag: NormalizedTag, kind: "add" | "remove"): Promise<SaveResult> => {
    const { result, changed, tagsBefore } = await tagCommand(tag, kind);
    if (changed) {
      offerUndo(tagOperationMessage(tag, kind), () =>
        kind === "add" ? undoAddedTag(tag) : undoRemovedTag(tag, tagsBefore),
      );
    }
    report(result);
    return result;
  };

  const addTag = async (raw: string): Promise<SaveResult> => {
    const tag = normalizeTag(raw);
    if (!tag) return { status: "saved" };
    return changeTag(tag, "add");
  };

  const removeTag = (tag: NormalizedTag) => changeTag(tag, "remove");

  const saveTitle = async (title: string, openedTitle: string): Promise<SaveResult> => {
    const before = latestSnapshot()?.title;
    // 入力を開いてから他でタイトルが変わっていたら、入力の値で上書きしない
    if (before !== undefined && before !== openedTitle) {
      return conflicted(SOURCE_CHANGED_MESSAGE);
    }
    const result = await patchSource({ title }, "タイトルを保存できませんでした。");
    if (result.status === "saved" && before !== undefined) {
      offerUndo(TITLE_CHANGED_MESSAGE, () =>
        undoPatch(
          (current) => (current.title === title ? { title: before } : null),
          "タイトルを元に戻せませんでした。",
          TITLE_UNDO_LOST_MESSAGE,
        ),
      );
    }
    return result;
  };

  const saveUrl = async (op: UrlOperation): Promise<SaveResult> => {
    const base = latestSnapshot();
    const applied = base ? applyUrlOperation(base.urls, op) : null;
    const lost = (): SaveResult => ({ ...conflicted(urlLostMessage(op)), lost: true });
    let result: SaveResult = applied
      ? await patchSource({ urls: applied }, "関連URLを保存できませんでした。")
      : lost();
    // 基準が古くて通らなかったときも、読み直した正本に対象の行が無ければ、入力を残しても保存し直せない。
    // 行を閉じるときに最新の並びからフォーカス先を選べるよう、読み直しを待つ
    const staleBase = result.status === "failed" && result.conflict && op.kind !== "add";
    if (!applied || staleBase) {
      await refetchSource();
      const fresh = latestSnapshot();
      if (!applied || !fresh || applyUrlOperation(fresh.urls, op) === null) result = lost();
    }
    // 削除は入力欄を持たないので、失敗はトーストで知らせる
    if (op.kind === "remove") report(result);
    if (applied && result.status === "saved") {
      offerUndo(urlOperationMessage(op), () =>
        undoPatch(
          (current) => {
            const reverted = revertUrlOperation(current.urls, op, applied);
            return reverted && { urls: reverted };
          },
          "関連URLを元に戻せませんでした。",
          URL_UNDO_LOST_MESSAGE,
        ),
      );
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
    noteProjection,
    runCommand,
    offerUndo,
    isMounted,
    showError,
    reportIfLeft,
    latestSnapshot,
    reloadSnapshot,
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

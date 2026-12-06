// 設定モーダル内の「タグ設定」セクション（ADR-0005）。
// prefix 定義の一覧・ラベル/色/並び順の編集・削除・新規追加と、データ中の未登録 prefix からの
// ワンクリック登録（candidates）を提供する。取得と変更は entities/tag の hook が持ち、ここは画面の状態と通知を扱う。
import WithTooltip from "../../../shared/ui/tooltip/WithTooltip";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import type { TagPrefix, TagPrefixColorKey } from "@mimimilli/shared";
import {
  useCreateTagPrefixMutation,
  useDeleteTagPrefixMutation,
  useReorderTagPrefixesMutation,
  useUpdateTagPrefixMutation,
} from "../../../entities/tag/model/tagPrefixMutations";
import { useTagPrefixCandidates, useTagPrefixes } from "../../../entities/tag/useTagPrefixes";
import { apiErrorMessage } from "../../../shared/lib/apiError";
import ConfirmDialog from "../../../shared/ui/dialog/ConfirmDialog";
import { useToast } from "../../../shared/ui/useToast";
import { I } from "../../../shared/ui/Icon";
import TagPrefixAddForm from "./TagPrefixAddForm";
import TagPrefixRow from "./TagPrefixRow";

const SECTION_LABEL_CLASS =
  "font-sans text-label font-semibold tracking-[0.08em] text-ink-2 uppercase";

export default function TagPrefixSettings() {
  const [newPrefix, setNewPrefix] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newColor, setNewColor] = useState<TagPrefixColorKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const [editingPrefix, setEditingPrefix] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<TagPrefix | null>(null);
  const editingLabelInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingPrefix !== null) editingLabelInputRef.current?.focus();
  }, [editingPrefix]);

  const prefixesQuery = useTagPrefixes();
  const candidatesQuery = useTagPrefixCandidates();

  const createMutation = useCreateTagPrefixMutation();
  const updateMutation = useUpdateTagPrefixMutation();
  const reorderMutation = useReorderTagPrefixesMutation();
  const deleteMutation = useDeleteTagPrefixMutation();

  const failed = (fallback: string) => ({
    onError: (e: unknown) => setError(apiErrorMessage(e, fallback)),
  });
  // 画面のローカル state は mutate の呼び出し単位の callback で更新し、閉じたあとにも要るトーストは
  // mutateAsync を await したあとに出す（ADR-0028）
  const createOptions = {
    ...failed("prefix を追加できませんでした"),
    onSuccess: () => {
      setError(null);
      setNewPrefix("");
      setNewLabel("");
      setNewColor(null);
    },
  };
  const createPrefix = async (input: Parameters<typeof createMutation.mutateAsync>[0]) => {
    let created;
    try {
      created = await createMutation.mutateAsync(input, createOptions);
    } catch {
      // 失敗の表示は createOptions の onError が出す
      return;
    }
    toast.show({
      message: `prefix「${created.label}」を追加しました`,
      variant: "info",
      dismissOnUnmount: false,
    });
  };
  const updateOptions = {
    ...failed("prefix を更新できませんでした"),
    onSuccess: () => setError(null),
  };
  const reorderOptions = {
    ...failed("並び順を変更できませんでした"),
    onSuccess: () => setError(null),
  };
  const deleteOptions = {
    ...failed("prefix を削除できませんでした"),
    onSuccess: () => setError(null),
  };
  const deletePrefix = async (prefix: string) => {
    try {
      await deleteMutation.mutateAsync(prefix, deleteOptions);
    } catch {
      // 失敗の表示は deleteOptions の onError が出す
      return;
    }
    toast.show({
      message: `prefix「${prefix}」を削除しました`,
      variant: "info",
      dismissOnUnmount: false,
    });
  };

  const isMutating =
    createMutation.isPending ||
    updateMutation.isPending ||
    reorderMutation.isPending ||
    deleteMutation.isPending;
  const prefixes = prefixesQuery.data ?? [];
  const candidates = candidatesQuery.data ?? [];

  const swapOrder = (index: number, otherIndex: number) => {
    const order = prefixes.map((p) => p.prefix);
    [order[index], order[otherIndex]] = [order[otherIndex]!, order[index]!];
    reorderMutation.mutate(order, reorderOptions);
  };

  const submitNew = () => {
    const prefix = newPrefix.trim();
    if (!prefix) return;
    void createPrefix({
      prefix,
      label: newLabel.trim() || prefix,
      color: newColor,
      protected: false,
    });
  };

  const startEditLabel = (p: TagPrefix) => {
    setEditingPrefix(p.prefix);
    setEditingLabel(p.label);
  };

  const commitEditLabel = (p: TagPrefix) => {
    const label = editingLabel.trim();
    setEditingPrefix(null);
    if (!label || label === p.label) return;
    updateMutation.mutate({ prefix: p.prefix, patch: { label } }, updateOptions);
  };

  return (
    <div className="flex flex-col gap-2">
      <span className={SECTION_LABEL_CLASS}>タグ設定（prefix 定義）</span>

      {/* 定義一覧（設定モーダルの本文スクロールに一本化。ここでは内側スクロールを持たない） */}
      <div className="flex flex-col rounded-[6px] border border-line-soft bg-paper-0">
        {prefixes.length === 0 && (
          <span className="px-3 py-2.5 text-secondary text-ink-2">prefix 定義がありません</span>
        )}
        {prefixes.map((p, index) => (
          <TagPrefixRow
            key={p.prefix}
            prefix={p}
            isEditing={editingPrefix === p.prefix}
            editingLabel={editingLabel}
            editingLabelInputRef={editingLabelInputRef}
            isMutating={isMutating}
            moveUpDisabled={isMutating || index === 0}
            moveDownDisabled={isMutating || index === prefixes.length - 1}
            onMoveUp={() => swapOrder(index, index - 1)}
            onMoveDown={() => swapOrder(index, index + 1)}
            onStartEditLabel={() => startEditLabel(p)}
            onEditingLabelChange={setEditingLabel}
            onCommitEditLabel={() => commitEditLabel(p)}
            onCancelEditLabel={() => setEditingPrefix(null)}
            onColorChange={(color) =>
              updateMutation.mutate({ prefix: p.prefix, patch: { color } }, updateOptions)
            }
            onProtectedChange={(isProtected) =>
              updateMutation.mutate(
                { prefix: p.prefix, patch: { protected: isProtected } },
                updateOptions,
              )
            }
            onRequestDelete={() => setDeleteTarget(p)}
          />
        ))}
      </div>

      {/* 新規追加 */}
      <TagPrefixAddForm
        prefix={newPrefix}
        label={newLabel}
        color={newColor}
        isMutating={isMutating}
        onPrefixChange={setNewPrefix}
        onLabelChange={setNewLabel}
        onColorChange={setNewColor}
        onSubmit={submitNew}
      />

      {/* 未登録 prefix のサジェスト */}
      {candidates.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-caption text-ink-2">データ内の未登録 prefix:</span>
          {candidates.map((c) => (
            <WithTooltip key={c.prefix} content={`「${c.prefix}/」を登録`}>
              <button
                type="button"
                disabled={isMutating}
                onClick={() =>
                  void createPrefix({
                    prefix: c.prefix,
                    label: c.prefix,
                    color: null,
                    protected: false,
                  })
                }
                className="inline-flex h-[22px] cursor-pointer items-center gap-1 rounded-[11px] border border-dashed border-line bg-paper-0 px-2 font-jp text-control text-ink-2 disabled:cursor-not-allowed"
              >
                <I.add size={10} />
                {c.prefix}
                <span className="font-mono text-ink-2">{c.count}</span>
              </button>
            </WithTooltip>
          ))}
        </div>
      )}

      {error && (
        <p role="alert" className="mll-selectable m-0 text-secondary text-danger">
          {error}
        </p>
      )}

      <AnimatePresence>
        {deleteTarget && (
          <ConfirmDialog
            title={`prefix「${deleteTarget.label}」を削除`}
            message={`この prefix 定義を削除します。作品に付いた ${deleteTarget.prefix}/ タグ自体は消えませんが、表示名・専用色・保護設定は失われます。`}
            confirmLabel="削除する"
            onCancel={() => setDeleteTarget(null)}
            onConfirm={() => {
              void deletePrefix(deleteTarget.prefix);
              setDeleteTarget(null);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

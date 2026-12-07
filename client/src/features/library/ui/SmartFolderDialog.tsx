import { useId, useMemo, useRef, useState } from "react";
import { NO_AUTOFILL_PROPS } from "../../../shared/ui/noAutofill";
import {
  definitionOf,
  ALL_SMART_FOLDER_ID,
  type GroupSortId,
  type SmartFolderWrite,
  type SortId,
  type TagPrefix,
} from "@mimimilli/shared";
import { groupSortOptions } from "../model/groupValueSort";
import { SORT_OPTIONS } from "../../../entities/library/types";
import { getGroupByLabel } from "../../../entities/library/smartFolderDefinitions";
import { groupByFromKey, groupByKey } from "../../../entities/smart-folder/groupByKey";
import Button from "../../../shared/ui/Button";
import { I } from "../../../shared/ui/Icon";
import IconButton from "../../../shared/ui/IconButton";
import Modal from "../../../shared/ui/dialog/Modal";
import FormRow from "./queryForm/FormRow";
import QueryForm from "./queryForm/QueryForm";
import SmartFolderSelect from "./SmartFolderSelect";
import {
  duplicateDraft,
  groupByOptions,
  groupDraft,
  withGroupBy,
  type SmartFolderDialogTarget,
} from "../model/smartFolderEditing";

interface SmartFolderDialogProps {
  target: SmartFolderDialogTarget;
  tagPrefixes: readonly TagPrefix[];
  /** 保存できたら true。失敗はダイアログを開いたままにする */
  onSave: (draft: SmartFolderWrite) => Promise<boolean>;
  onClose: () => void;
}

function initialDraft(target: SmartFolderDialogTarget, tagPrefixes: readonly TagPrefix[]) {
  if (target.kind === "edit") return definitionOf(target.folder);
  if (target.kind === "duplicate") return duplicateDraft(target.folder);
  if (target.kind === "save") return target.draft;
  const first = groupByOptions(tagPrefixes, null)[0]!;
  return groupDraft(groupByFromKey(first.key)!);
}

function titleOf(target: SmartFolderDialogTarget): string {
  if (target.kind === "edit") return `「${target.folder.name}」を編集`;
  if (target.kind === "duplicate") return `「${target.folder.name}」を複製`;
  if (target.kind === "save") return "検索を保存";
  return "グループ分けを追加";
}

/** 開いた元が消えたときの戻し先。保存して開いたフォルダーの行、サイドバーを閉じていれば結果面（一覧は移動先の読み込みで作り直されるので、一覧の行は使わない） */
function focusReturnFallback(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('[data-sidebar-row][aria-current="true"]') ??
    document.querySelector<HTMLElement>("[data-results-pane]")
  );
}

export default function SmartFolderDialog({
  target,
  tagPrefixes,
  onSave,
  onClose,
}: SmartFolderDialogProps) {
  const [initial] = useState(() => initialDraft(target, tagPrefixes));
  const [draft, setDraft] = useState<SmartFolderWrite>(initial);
  const [saving, setSaving] = useState(false);
  const [queryValid, setQueryValid] = useState(true);
  const formRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const sortRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const isAll = target.kind === "edit" && target.folder.id === ALL_SMART_FOLDER_ID;
  const close = () => {
    if (!saving) onClose();
  };

  const groupByChoices = useMemo(
    () => [
      ...(target.kind !== "group" ? [{ value: "", label: "なし" }] : []),
      ...groupByOptions(tagPrefixes, draft.groupBy).map((option) => ({
        value: option.key,
        label: option.label,
      })),
    ],
    [target.kind, tagPrefixes, draft.groupBy],
  );
  const groupSortChoices = useMemo(
    () =>
      groupSortOptions(draft.groupBy).map((option) => ({ value: option.id, label: option.label })),
    [draft.groupBy],
  );
  const sortChoices = useMemo(
    () => [
      { value: "", label: "既定なし（引き継ぐ）" },
      ...SORT_OPTIONS.map((option) => ({ value: option.id, label: option.label })),
    ],
    [],
  );
  const groupByLabel = draft.groupBy === null ? "" : getGroupByLabel(draft.groupBy, tagPrefixes);
  const canSave = !saving && queryValid && draft.name.trim() !== "";

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    const saved = await onSave(draft);
    if (!saved) setSaving(false);
  };

  return (
    <Modal
      onClose={close}
      fallbackFocus={focusReturnFallback}
      initialFocusEl={() => (isAll ? sortRef.current : nameRef.current)}
      size={620}
      height="short"
      labelledBy={titleId}
      canBackdropClose={() => !saving}
      onSubmit={(event) => {
        event.preventDefault();
        // 条件のフォームの中の Enter（タグの入力など）は、その入力の確定で、保存ではない
        const active = document.activeElement;
        if (active !== nameRef.current && formRef.current?.contains(active)) return;
        void save();
      }}
    >
      <div className="mll-dlg-h">
        <span id={titleId}>{titleOf(target)}</span>
        <IconButton icon={I.x} label="閉じる" size="sm" disabled={saving} onClick={close} />
      </div>
      <div className="mll-qf-body" ref={formRef}>
        <QueryForm
          query={draft.query}
          onQueryChange={(query) => setDraft((current) => ({ ...current, query }))}
          savedQuery={initial.query}
          tagPrefixes={[...tagPrefixes]}
          group={null}
          disabled={isAll || saving}
          onValidityChange={setQueryValid}
          header={
            <FormRow label="名前">
              <input
                {...NO_AUTOFILL_PROPS}
                ref={nameRef}
                type="text"
                className="mll-ce__input is-wide"
                aria-label="名前"
                value={draft.name}
                placeholder="名前"
                disabled={isAll}
                readOnly={saving}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </FormRow>
          }
          footer={
            <>
              <FormRow label="グループ分け">
                <SmartFolderSelect
                  label="グループ分け"
                  value={groupByKey(draft.groupBy)}
                  options={groupByChoices}
                  disabled={isAll || saving}
                  onChange={(key) => setDraft(withGroupBy(draft, groupByFromKey(key), initial))}
                />
              </FormRow>
              {draft.groupSort !== null && (
                <FormRow label={`${groupByLabel}のソート`}>
                  <SmartFolderSelect
                    label={`${groupByLabel}のソート`}
                    value={draft.groupSort}
                    options={groupSortChoices}
                    disabled={saving}
                    onChange={(value) => setDraft({ ...draft, groupSort: value as GroupSortId })}
                  />
                </FormRow>
              )}
              <FormRow label={draft.groupBy === null ? "既定のソート" : "作品のソート"}>
                <SmartFolderSelect
                  label={draft.groupBy === null ? "既定のソート" : "作品のソート"}
                  value={draft.sort?.id ?? ""}
                  options={sortChoices}
                  disabled={saving}
                  triggerRef={sortRef}
                  onChange={(value) =>
                    setDraft({
                      ...draft,
                      sort:
                        value === ""
                          ? null
                          : { id: value as SortId, fixed: draft.sort?.fixed ?? false },
                    })
                  }
                />
              </FormRow>
              {draft.sort !== null && (
                <FormRow label="">
                  <label className="mll-qf__check">
                    <input
                      type="checkbox"
                      checked={draft.sort.fixed}
                      disabled={saving}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          sort: { id: draft.sort!.id, fixed: event.target.checked },
                        })
                      }
                    />
                    このソートで固定する
                  </label>
                </FormRow>
              )}
            </>
          }
        />
      </div>
      <div className="mll-dlg-f">
        <Button type="button" variant="quiet" size="sm" disabled={saving} onClick={close}>
          キャンセル
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={draft.name.trim() === "" || !queryValid}
          softDisabled={saving}
        >
          保存
        </Button>
      </div>
    </Modal>
  );
}

import { useId, useMemo, useRef, useState } from "react";
import { NO_AUTOFILL_PROPS } from "../../../shared/ui/noAutofill";
import {
  definitionOf,
  queryToCondition,
  rootChildren,
  ALL_SMART_FOLDER_ID,
  type GroupSortId,
  type SmartFolderWrite,
  type SortId,
  type TagPrefix,
} from "@mimimilli/shared";
import { queryOfCondition } from "../../../entities/library/queryCondition";
import { groupSortOptions } from "../model/groupValueSort";
import { SORT_OPTIONS } from "../../../entities/library/types";
import { getGroupByLabel } from "../../../entities/library/smartFolderDefinitions";
import { groupByFromKey, groupByKey } from "../../../entities/smart-folder/groupByKey";
import Button from "../../../shared/ui/Button";
import { I } from "../../../shared/ui/Icon";
import IconButton from "../../../shared/ui/IconButton";
import Modal from "../../../shared/ui/dialog/Modal";
import SmartFolderSelect from "./SmartFolderSelect";
import {
  conditionRowText,
  duplicateDraft,
  groupByOptions,
  groupDraft,
  withGroupBy,
  withoutRootChild,
  type SmartFolderDialogTarget,
} from "../model/smartFolderEditing";

interface SmartFolderDialogProps {
  target: SmartFolderDialogTarget;
  /** 「すべて」の並び（「すべて」と同じ、の表示に使う） */
  allSort: SortId;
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

/** 括弧の中に括弧が入らないよう、並び名の（）は「・」に置き換える */
function sortLabel(sort: SortId): string {
  const label = SORT_OPTIONS.find((option) => option.id === sort)?.label ?? sort;
  return label.replace(/（(.*)）/, "・$1");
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
  allSort,
  tagPrefixes,
  onSave,
  onClose,
}: SmartFolderDialogProps) {
  const [initial] = useState(() => initialDraft(target, tagPrefixes));
  const [draft, setDraft] = useState<SmartFolderWrite>(initial);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const sortRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const nameId = useId();
  const isAll = target.kind === "edit" && target.folder.id === ALL_SMART_FOLDER_ID;
  const close = () => {
    if (!saving) onClose();
  };

  const condition = queryToCondition(draft.query);
  const children = rootChildren(condition);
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
      ...(!isAll ? [{ value: "", label: `「すべて」と同じ（${sortLabel(allSort)}）` }] : []),
      ...SORT_OPTIONS.map((option) => ({ value: option.id, label: option.label })),
    ],
    [isAll, allSort],
  );
  const groupByLabel = draft.groupBy === null ? "" : getGroupByLabel(draft.groupBy, tagPrefixes);
  const canSave = !saving && draft.name.trim() !== "";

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
        void save();
      }}
    >
      <div className="mll-dlg-h">
        <span id={titleId}>{titleOf(target)}</span>
        <IconButton icon={I.x} label="閉じる" size="sm" disabled={saving} onClick={close} />
      </div>
      <div className="mll-dlg-b">
        <div className="mll-fld">
          <label htmlFor={nameId}>名前</label>
          <input
            {...NO_AUTOFILL_PROPS}
            ref={nameRef}
            id={nameId}
            type="text"
            value={draft.name}
            placeholder="名前"
            disabled={isAll}
            readOnly={saving}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
        </div>
        <div className="mll-fld is-top">
          <span className="lb">条件</span>
          {children.length === 0 ? (
            <div className="mll-condsum">なし（すべての作品）</div>
          ) : (
            <div className="mll-condlist">
              {children.map((child, index) => (
                <div key={`${index}:${conditionRowText(child)}`} className="mll-condrow">
                  <span>{conditionRowText(child)}</span>
                  {!isAll && (
                    <IconButton
                      icon={I.x}
                      label="この条件を外す"
                      size="xs"
                      disabled={saving}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          query: queryOfCondition(withoutRootChild(condition, index)),
                        })
                      }
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="mll-fld">
          <SmartFolderSelect
            label="グループ分け"
            value={groupByKey(draft.groupBy)}
            options={groupByChoices}
            disabled={isAll || saving}
            onChange={(key) => setDraft(withGroupBy(draft, groupByFromKey(key), initial))}
          />
        </div>
        {draft.groupSort !== null && (
          <div className="mll-fld">
            <SmartFolderSelect
              label={`${groupByLabel}のソート`}
              value={draft.groupSort}
              options={groupSortChoices}
              disabled={saving}
              onChange={(value) => setDraft({ ...draft, groupSort: value as GroupSortId })}
            />
          </div>
        )}
        <div className="mll-fld">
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
                  value === "" ? null : { id: value as SortId, fixed: draft.sort?.fixed ?? false },
              })
            }
          />
        </div>
      </div>
      <div className="mll-dlg-f">
        <Button type="button" variant="quiet" size="sm" disabled={saving} onClick={close}>
          キャンセル
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={draft.name.trim() === ""}
          softDisabled={saving}
        >
          保存
        </Button>
      </div>
    </Modal>
  );
}

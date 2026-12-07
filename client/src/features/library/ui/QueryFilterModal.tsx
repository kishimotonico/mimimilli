import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { type LibraryQuery, type TagPrefix } from "@mimimilli/shared";
import { useLibraryActions } from "../../../entities/library/model/libraryNavigationHooks";
import { buildFilterTag } from "../model/libraryPresentation";
import { RECENT_FIELDS, recordRecentValue } from "../../../entities/library/recentValues";
import {
  withDraftQuery,
  type ResolvedLibraryView,
} from "../../../entities/library/resolveLibraryView";
import { getGroupByLabel } from "../../../entities/library/smartFolderDefinitions";
import Button from "../../../shared/ui/Button";
import { I } from "../../../shared/ui/Icon";
import IconButton from "../../../shared/ui/IconButton";
import Modal from "../../../shared/ui/dialog/Modal";
import { isComposingKey } from "../../../shared/ui/layer/keys";
import { saveOps } from "../model/saveSearch";
import { useDraftCount } from "../model/useDraftCount";
import { useOpenSaveDialog } from "../model/useSaveSearch";
import QueryForm, { type FormSelectedValue } from "./queryForm/QueryForm";
import type { SelectedGroupValue } from "./SelectedValueChip";

interface QueryFilterModalProps {
  /** 開いたときの今の一覧。下書きの初期値（view.query）・保存の判定・件数の母集団の定義を持つ */
  view: ResolvedLibraryView;
  tagPrefixes: TagPrefix[];
  /** 値を選んでいるときの、その値（読み取りの行と、件数・候補の母集団に使う） */
  selectedValue?: SelectedGroupValue;
  onClose: () => void;
}

function formSelectedValue(selected: SelectedGroupValue): FormSelectedValue {
  return selected.groupBy.kind === "addedYear"
    ? { groupBy: selected.groupBy, tag: null, yearText: `追加日: ${selected.value}年` }
    : {
        groupBy: selected.groupBy,
        tag: buildFilterTag(selected.groupBy, selected.value),
        yearText: null,
      };
}

/**
 * 条件のモーダル（バーの「条件」で開く。見出しは「絞り込み」）。全種類の行をいつも並べ、下書きを編集して「適用」で一覧に効かせる。
 * 件数は下書きで数え直す。キャンセルは下書きを捨てるだけ。保存の操作は、適用せずに、下書きのまま保存のダイアログへ進める
 */
export default function QueryFilterModal({
  view,
  tagPrefixes,
  selectedValue,
  onClose,
}: QueryFilterModalProps) {
  const actions = useLibraryActions();
  const [draft, setDraft] = useState<LibraryQuery>(view.query);
  const [valid, setValid] = useState(true);
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const group = selectedValue ? { by: selectedValue.groupBy, value: selectedValue.value } : null;
  const count = useDraftCount(
    draft,
    group,
    view.kind === "value-list"
      ? { groupBy: view.groupBy, groupSort: view.groupSort, definition: view.folder.query }
      : null,
  );
  const countUnit = view.kind === "value-list" ? getGroupByLabel(view.groupBy, tagPrefixes) : null;
  const draftView = useMemo(() => withDraftQuery(view, draft), [view, draft]);
  const getDraftView = useCallback(() => draftView, [draftView]);
  const openSaveDialog = useOpenSaveDialog(getDraftView);
  const ops = saveOps(draftView);
  const saveLabel = ops.includes("save")
    ? "検索を保存…"
    : ops.includes("saveAs")
      ? "別名で保存…"
      : null;

  const apply = () => {
    if (!valid) return;
    const result = actions.applyQuery(draft);
    if (!result.ok) return;
    for (const field of RECENT_FIELDS) {
      const value = draft[field];
      if (value !== null && JSON.stringify(value) !== JSON.stringify(view.query[field])) {
        recordRecentValue(field, value as never);
      }
    }
    onClose();
  };

  const applyRef = useRef(apply);
  applyRef.current = apply;
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Enter" || isComposingKey(event)) return;
      const target = event.target as HTMLElement | null;
      const dialog = bodyRef.current?.closest("[role=dialog]");
      if (!target || !dialog?.contains(target)) return;
      if (target.closest("input, textarea, select, button, a, [role=combobox]")) return;
      event.preventDefault();
      applyRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <Modal
      onClose={onClose}
      size={480}
      height="short"
      labelledBy={titleId}
      initialFocusEl={() =>
        bodyRef.current?.querySelector<HTMLElement>(".mll-tagband__addtag") ?? null
      }
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="mll-dlg-h">
        <span id={titleId}>絞り込み</span>
        <IconButton icon={I.x} label="閉じる" size="sm" onClick={onClose} />
      </div>
      <div className="mll-qf-body" ref={bodyRef}>
        <QueryForm
          query={draft}
          onQueryChange={setDraft}
          savedQuery={view.folder.query}
          tagPrefixes={tagPrefixes}
          group={group}
          selectedValue={selectedValue ? formSelectedValue(selectedValue) : undefined}
          onValidityChange={setValid}
        />
      </div>
      <div className="mll-dlg-f mll-qf-foot">
        <span className="mll-qf__count" data-stale={count.stale || undefined}>
          {countUnit !== null && `${countUnit} `}
          {count.total === undefined ? "—" : count.total} 件
        </span>
        <Button type="button" variant="quiet" size="sm" onClick={onClose}>
          キャンセル
        </Button>
        {saveLabel && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!valid}
            onClick={() => {
              if (openSaveDialog()) onClose();
            }}
          >
            {saveLabel}
          </Button>
        )}
        <Button type="button" variant="primary" size="sm" disabled={!valid} onClick={apply}>
          適用
        </Button>
      </div>
    </Modal>
  );
}

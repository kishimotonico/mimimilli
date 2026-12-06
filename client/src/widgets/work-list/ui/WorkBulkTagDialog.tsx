import { useCallback, useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { normalizeTag } from "@mimimilli/shared";
import { getBulkWorkTagCounts } from "../../../entities/work/api";
import { WORK_QUERY_KEYS } from "../../../entities/work/queryKeys";
import { allTagsQueryOptions } from "../../../entities/tag/allTagsQueryOptions";
import Button from "../../../shared/ui/Button";
import Modal, { ModalFooter, ModalHeader } from "../../../shared/ui/dialog/Modal";
import TagCombobox from "../../../shared/ui/TagCombobox";

interface WorkBulkTagDialogProps {
  workIds: readonly string[];
  onSelect: (tag: string) => void;
  onClose: () => void;
}

/** 選んだ作品にタグを1つ付ける。一部・全件に付いているタグは候補の横に件数を出す */
export default function WorkBulkTagDialog({ workIds, onSelect, onClose }: WorkBulkTagDialogProps) {
  const titleId = useId();
  const total = workIds.length;
  const tagsQuery = useQuery(allTagsQueryOptions);
  const countsQuery = useQuery({
    queryKey: WORK_QUERY_KEYS.bulkTagCounts(workIds),
    queryFn: ({ signal }) => getBulkWorkTagCounts(workIds, { signal }),
    gcTime: 0,
    staleTime: 0,
  });
  const counts = countsQuery.data;

  // 件数が確定するまで（取得中・失敗）は既存のタグを選べない。新しいタグの作成は件数に関係なく可
  const annotate = useCallback(
    (tag: string) => {
      if (!counts) return { note: countsQuery.isError ? "" : "確認中", disabled: true };
      const count = counts[normalizeTag(tag) ?? tag] ?? 0;
      if (count === 0) return null;
      if (count >= total)
        return { note: total === 1 ? "付与済み" : "全件に付与済み", disabled: true };
      return { note: `${count}件に付与済み` };
    },
    [counts, countsQuery.isError, total],
  );

  return (
    <Modal onClose={onClose} size={440} labelledBy={titleId}>
      <ModalHeader
        titleId={titleId}
        title={total >= 2 ? `${total}件にタグを追加` : "タグを追加"}
        onClose={onClose}
      />
      <div className="px-[18px] py-4">
        <TagCombobox
          focusOnMount
          width="full"
          suggestions={tagsQuery.data ?? []}
          annotate={annotate}
          onSelect={onSelect}
          onCancel={onClose}
        />
        {countsQuery.isError && (
          <p role="alert" className="m-0 mt-2 text-secondary text-[var(--r-coral)]">
            付与済みのタグの取得に失敗しました
          </p>
        )}
      </div>
      <ModalFooter>
        <Button variant="quiet" size="md" onClick={onClose}>
          キャンセル
        </Button>
      </ModalFooter>
    </Modal>
  );
}

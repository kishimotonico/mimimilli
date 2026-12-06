import { AnimatePresence } from "motion/react";
import { useAtomValue, useSetAtom } from "jotai";
import { useQuery } from "@tanstack/react-query";
import type { NormalizedTag } from "@mimimilli/shared";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";
import { librarySelectedWorkIdAtom } from "../../../entities/library/model/navigationAtoms";
import { openWorkPageAtom } from "../../../entities/work/model/navigationActions";
import { workDetailQueryOptions } from "../../../entities/work/workDetailQueryOptions";
import { useLibraryPreviewActions } from "../model/useLibraryPreviewActions";
import { clearWorkSelectionAtom } from "../../../entities/library/model/workSelectionAtoms";
import PreviewPaneSlide from "./PreviewPaneSlide";

interface LibraryPreviewSlotProps {
  view: ResolvedLibraryView;
  searchQuery: string;
  onTagClick: (tag: NormalizedTag, opts: { ctrlKey: boolean; metaKey: boolean }) => void;
}

/** 作品選択時のみスライドインする右ペイン（ADR-0012 §3）。list/grid どちらでも同じ配線。
 *  選択を読むので、一覧とは別の部品にして選択の変化の描き直しをここに閉じ込める。
 *  selectedWorkId が非nullの間だけマウントする境界にすることで、退出中も AnimatePresence が
 *  凍結した最後の selectedWork を表示し続ける（RQキャッシュへの暗黙依存を断つ）。 */
export default function LibraryPreviewSlot({
  view,
  searchQuery,
  onTagClick,
}: LibraryPreviewSlotProps) {
  const selectedWorkId = useAtomValue(librarySelectedWorkIdAtom);
  const clearSelection = useSetAtom(clearWorkSelectionAtom);
  const openWorkPage = useSetAtom(openWorkPageAtom);
  const workDetailQuery = useQuery(workDetailQueryOptions(selectedWorkId));
  const selectedWork = workDetailQuery.data ?? null;
  const previewActions = useLibraryPreviewActions({ selectedWork, openWorkPage });

  return (
    <AnimatePresence>
      {selectedWorkId !== null && (
        <PreviewPaneSlide
          key="preview"
          onClose={() => clearSelection()}
          selectedWork={selectedWork}
          isSelectedWorkLoading={workDetailQuery.isPending}
          isSelectedWorkError={workDetailQuery.isError}
          onRetrySelectedWork={workDetailQuery.refetch}
          playingTrackIndex={previewActions.playingTrackIndexForSelected}
          isPlaybackActive={previewActions.isPlaybackActive}
          onTagClick={onTagClick}
          view={view}
          searchQuery={searchQuery}
          onOpenWorkPage={previewActions.handleOpenWorkPage}
        />
      )}
    </AnimatePresence>
  );
}

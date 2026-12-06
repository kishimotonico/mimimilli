import { useRef } from "react";
import type { NormalizedTag, Work } from "@mimimilli/shared";
import type { ResolvedLibraryView } from "../../../../entities/library/resolveLibraryView";
import { useLibraryBookmarkMutation } from "../../../../entities/library/model/useLibraryBookmarkMutation";
import { useUnregisterWorkMutation } from "../../../../entities/work/model/workMutations";
import { useUnregisterAftermath } from "../useUnregisterAftermath";
import { WorkPane } from "./WorkPane";

interface WorkPanePatchScopeProps {
  work: Work;
  view: ResolvedLibraryView;
  searchQuery: string;
  playingTrackIndex: number | null;
  isPlaybackActive?: boolean;
  onTagClick: (tag: NormalizedTag, opts: { ctrlKey: boolean; metaKey: boolean }) => void;
  onOpenWorkPage: () => void;
}

/** 作品単位でブックマークと登録解除の mutation を生成する。親で key={work.id} を付けてマウントし直すこと。 */
export function WorkPanePatchScope({ work, view, searchQuery, ...rest }: WorkPanePatchScopeProps) {
  const bookmarkMutation = useLibraryBookmarkMutation(view, searchQuery);
  const deleteMutation = useUnregisterWorkMutation();
  const detailRootRef = useRef<HTMLDivElement>(null);
  const afterUnregister = useUnregisterAftermath(view, searchQuery);

  // 作品が消えると詳細ごと︙も消える
  const prepareUnregister = (workId: string) => {
    const commit = afterUnregister([workId], () => detailRootRef.current);
    return () => commit();
  };

  return (
    <div ref={detailRootRef} className="contents">
      <WorkPane
        work={work}
        bookmarkMutation={bookmarkMutation}
        deleteMutation={deleteMutation}
        prepareUnregister={prepareUnregister}
        {...rest}
      />
    </div>
  );
}

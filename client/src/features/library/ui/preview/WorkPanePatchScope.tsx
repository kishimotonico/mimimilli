import { useRef } from "react";
import type { NormalizedTag, Work } from "@mimimilli/shared";
import type { ReadyLibraryViewState } from "../../model/useLibraryNavigation";
import { useLibraryBookmarkMutation } from "../../model/useLibraryQueries";
import { useUnregisterWorkMutation } from "../../../../entities/work/model/workMutations";
import { useUnregisterAftermath } from "../useUnregisterAftermath";
import { WorkPane } from "./WorkPane";

interface WorkPanePatchScopeProps {
  work: Work;
  nav: ReadyLibraryViewState;
  searchQuery: string;
  playingTrackIndex: number | null;
  isPlaybackActive?: boolean;
  onTagClick: (tag: NormalizedTag, opts: { ctrlKey: boolean; metaKey: boolean }) => void;
  onOpenWorkPage: () => void;
}

/** 作品単位でブックマークと登録解除の mutation を生成する。親で key={work.id} を付けてマウントし直すこと。 */
export function WorkPanePatchScope({ work, nav, searchQuery, ...rest }: WorkPanePatchScopeProps) {
  const bookmarkMutation = useLibraryBookmarkMutation(nav.view, searchQuery);
  const deleteMutation = useUnregisterWorkMutation();
  const detailRootRef = useRef<HTMLDivElement>(null);
  const afterUnregister = useUnregisterAftermath(nav.view, searchQuery);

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

import { useCallback, useEffect } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiRequestError } from "../../../shared/api/http";
import type { NormalizedTag } from "@mimimilli/shared";
import { workPageIdAtom } from "../../../entities/work/model/navigationAtoms";
import { workDetailQueryOptions } from "../../../entities/work/workDetailQueryOptions";
import { leaveMissingWorkPageAtom } from "../../../entities/navigation/model/appRouteStore";
import {
  playerIsPlayingOrLoadingAtom,
  playingTrackIndexAtom,
  playingWorkIdAtom,
} from "../../../entities/player/model/atoms";
import {
  useLibraryActions,
  useLibraryView,
} from "../../../entities/library/model/useLibraryNavigation";
import { useLibraryBookmarkMutation } from "../../../entities/library/model/useLibraryBookmarkMutation";
import { useUnregisterWorkMutation } from "../../../entities/work/model/workMutations";
import CollectionStatus from "../../../shared/ui/CollectionStatus";
import { WorkPage } from "./preview/WorkPage";
import { neighborInCachedWorks } from "../../../entities/library/model/neighborInCachedWorks";
import { focusListOnReturnAtom } from "../../../widgets/work-list/model/focusListOnReturnAtom";

export default function WorkPageView() {
  const workId = useAtomValue(workPageIdAtom);
  const playingWorkId = useAtomValue(playingWorkIdAtom);
  const playingTrackIndex = useAtomValue(playingTrackIndexAtom);
  const isPlaybackActive = useAtomValue(playerIsPlayingOrLoadingAtom);
  const leaveMissingWorkPage = useSetAtom(leaveMissingWorkPageAtom);
  const queryClient = useQueryClient();
  const setFocusListOnReturn = useSetAtom(focusListOnReturnAtom);
  const { clickTag } = useLibraryActions();
  const view = useLibraryView();
  const searchQuery = view?.q ?? "";

  const workQuery = useQuery(workDetailQueryOptions(workId));
  const bookmarkMutation = useLibraryBookmarkMutation(view, searchQuery);
  const deleteMutation = useUnregisterWorkMutation();

  // 作品が存在しない（登録解除済み・URLで直接開いた削除済み作品）と404で確認したら、置き換えでライブラリへ戻る。
  // ネットワーク断・5xx等の一時的な失敗では留まりエラー表示・再試行を出す。
  useEffect(() => {
    if (
      workId !== null &&
      workQuery.error instanceof ApiRequestError &&
      workQuery.error.status === 404
    ) {
      leaveMissingWorkPage(workId);
    }
  }, [workId, workQuery.error, leaveMissingWorkPage]);

  const work = workQuery.data ?? null;
  const isCurrentWorkPlaying = work !== null && playingWorkId === work.id;

  // 一覧が描画されない。隣の作品を確定時に決めて持ち帰り、ライブラリへ戻って一覧が描画されたときに一覧が移す。
  // 戻る先が作品一覧でなければ（値一覧など）移す先が無いので、要求を立てない
  const prepareUnregister = (id: string) => {
    if (view?.kind !== "works") return () => {};
    const neighborId = neighborInCachedWorks(queryClient, view, searchQuery, id);
    return () => setFocusListOnReturn({ neighborId });
  };

  const handleTagClick = useCallback(
    (tag: NormalizedTag, opts: { ctrlKey: boolean; metaKey: boolean }) => clickTag(tag, opts),
    [clickTag],
  );

  if (!work) {
    return (
      <div className="mx-auto flex h-full max-w-[880px] flex-col px-10 py-10">
        {workQuery.isPending ? (
          <CollectionStatus variant="list" kind="loading" />
        ) : (
          <CollectionStatus variant="list" kind="error" onRetry={workQuery.refetch} />
        )}
      </div>
    );
  }

  return (
    <WorkPage
      key={work.id}
      work={work}
      playingTrackIndex={isCurrentWorkPlaying ? (playingTrackIndex ?? null) : null}
      isPlaybackActive={isPlaybackActive}
      bookmarkMutation={bookmarkMutation}
      deleteMutation={deleteMutation}
      onTagClick={handleTagClick}
      prepareUnregister={prepareUnregister}
    />
  );
}

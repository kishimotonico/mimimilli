import type { Work } from "@mimimilli/shared";
import { I } from "../../../../shared/ui/Icon";
import IconButton from "../../../../shared/ui/IconButton";
import { apiErrorMessage } from "../../../../shared/lib/apiError";
import type { BookmarkWorkMutation } from "../../../../entities/work/model/workMutations";

interface WorkBookmarkButtonProps {
  work: Work;
  bookmarkMutation: BookmarkWorkMutation;
}

export function WorkBookmarkButton({ work, bookmarkMutation }: WorkBookmarkButtonProps) {
  const toggle = () => {
    if (bookmarkMutation.isPending) return;
    bookmarkMutation.reset();
    bookmarkMutation.mutate({ workId: work.id, bookmarked: !work.bookmarked });
  };

  return (
    <IconButton
      icon={I.heart}
      label={work.bookmarked ? "ブックマークを解除" : "ブックマークに追加"}
      size="sm"
      active={work.bookmarked}
      disabled={bookmarkMutation.isPending}
      className={work.bookmarked ? "[&_svg]:fill-current" : undefined}
      onClick={toggle}
    />
  );
}

/** ブックマーク更新の失敗。アクション列の外（下）に置く。 */
export function WorkBookmarkError({
  bookmarkMutation,
}: Pick<WorkBookmarkButtonProps, "bookmarkMutation">) {
  if (!bookmarkMutation.error) return null;
  return (
    <p className="mle-prv__edit-error" role="alert">
      {apiErrorMessage(bookmarkMutation.error, "ブックマークを更新できませんでした。")}
    </p>
  );
}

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
  const error = bookmarkMutation.error
    ? apiErrorMessage(bookmarkMutation.error, "ブックマークを更新できませんでした。")
    : null;

  return (
    <>
      <IconButton
        icon={I.heart}
        label={work.bookmarked ? "ブックマークを解除" : "ブックマークに追加"}
        size="sm"
        active={work.bookmarked}
        disabled={bookmarkMutation.isPending}
        className={work.bookmarked ? "[&_svg]:fill-current" : undefined}
        onClick={toggle}
      />
      {error && (
        <p className="mle-prv__edit-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

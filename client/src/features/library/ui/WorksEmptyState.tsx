import { formatKeyword } from "@mimimilli/shared";
import CollectionStatus from "../../../shared/ui/CollectionStatus";
import { buildEmptyWorksHint, buildEmptyWorksMessage } from "../model/emptyWorks";
import RefinementActions from "./RefinementActions";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";

interface Props {
  variant: "list" | "grid";
  view: ResolvedLibraryView;
  onClearSearch: () => void;
  onSearchInAll: () => void;
  onClearTags: () => void;
}

/** 作品一覧が0件のときの案内。保存と違う条件（タグ・キーワードなど）があれば「すべて」で探す入口を出す */
export default function WorksEmptyState({
  variant,
  view,
  onClearSearch,
  onSearchInAll,
  onClearTags,
}: Props) {
  const hasSelectedTags = view.changed.includes("tags");
  const query =
    view.changed.includes("keyword") && view.query.keyword !== null
      ? formatKeyword(view.query.keyword)
      : "";
  const isFiltered = view.modified;
  return (
    <CollectionStatus
      variant={variant}
      kind="empty"
      message={buildEmptyWorksMessage(query, hasSelectedTags)}
      hint={buildEmptyWorksHint(view.folder.query, isFiltered)}
      action={
        isFiltered ? (
          <RefinementActions
            folderId={view.folder.id}
            hasQuery={query !== ""}
            hasSelectedTags={hasSelectedTags}
            onSearchInAll={onSearchInAll}
            onClearSearch={onClearSearch}
            onClearTags={onClearTags}
          />
        ) : undefined
      }
    />
  );
}

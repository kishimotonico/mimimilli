import { normalizeSearchQuery, queryToCondition } from "@mimimilli/shared";
import { hasChipOrSearchRefinement } from "../../../entities/library/refinement";
import CollectionStatus from "../../../shared/ui/CollectionStatus";
import { buildEmptyWorksHint, buildEmptyWorksMessage } from "../model/emptyWorks";
import RefinementActions from "./RefinementActions";
import type { ResolvedLibraryView } from "../../../entities/library/resolveLibraryView";

interface Props {
  variant: "list" | "grid";
  view: ResolvedLibraryView;
  searchQuery: string;
  onClearSearch: () => void;
  onSearchInAll: () => void;
  onClearTags: () => void;
}

/** 作品一覧が0件のときの案内。絞り込み（チップ・検索語）があれば「すべて」で探す入口を出す */
export default function WorksEmptyState({
  variant,
  view,
  searchQuery,
  onClearSearch,
  onSearchInAll,
  onClearTags,
}: Props) {
  const hasSelectedTags = view.selectedTags.length > 0;
  const query = normalizeSearchQuery(searchQuery);
  const isFiltered = hasChipOrSearchRefinement({ selectedTags: view.selectedTags, q: searchQuery });
  return (
    <CollectionStatus
      variant={variant}
      kind="empty"
      message={buildEmptyWorksMessage(query, hasSelectedTags)}
      hint={buildEmptyWorksHint(queryToCondition(view.folder.query), isFiltered)}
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

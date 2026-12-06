import { useQuery } from "@tanstack/react-query";
import { libraryTotalQueryOptions } from "../../../entities/work/libraryTotalQueryOptions";
import { formatDuration } from "../../../shared/lib/format";
import {
  computeCollectionStatsDisplay,
  type CollectionStatsDisplay,
} from "../model/libraryPresentation";

/** サイドバーの最下部に出すライブラリ全体の統計。取得中は何も出さない */
export function LibraryStatsFoot({ stats }: { stats: CollectionStatsDisplay }) {
  if (stats.status === "ready") {
    return (
      <div className="mll-sidebar__foot">
        {stats.count}作品 · {stats.trackCount}トラック ·{" "}
        {formatDuration(stats.durationSec) ?? "0:00"}
      </div>
    );
  }
  if (stats.status === "error") {
    return <div className="mll-sidebar__foot">統計の取得に失敗しました</div>;
  }
  return null;
}

export default function LibrarySidebarStats() {
  const totalQuery = useQuery(libraryTotalQueryOptions);
  const stats = computeCollectionStatsDisplay(
    totalQuery.isLoading,
    totalQuery.isError,
    totalQuery.data?.total,
    totalQuery.data?.stats,
  );
  return <LibraryStatsFoot stats={stats} />;
}

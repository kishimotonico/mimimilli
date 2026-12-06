import { Component, Suspense, type ReactNode } from "react";
import { QueryErrorResetBoundary } from "@tanstack/react-query";
import type { WorkListItem } from "@mimimilli/shared";
import type { WorksView } from "../../../entities/library/resolveLibraryView";
import { useSuspenseLibraryWorks } from "../model/useLibraryQueries";
import { folderWorksResetKey } from "../../../entities/library/model/folderWorksRequest";
import CollectionStatus from "../../../shared/ui/CollectionStatus";

interface WorksResult {
  works: WorkListItem[];
  hasNextPage: boolean;
  worksTotal: number | undefined;
  worksStats: { trackCount: number; durationSec: number } | undefined;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  refetchWorks: () => void;
}

// LibraryWorksBoundary は作品一覧を表示する結果面でのみ使う。値一覧は
// works query 自体を発行しないため、呼び出し側（LibraryView）でこの境界に入らない。

interface Props {
  view: WorksView;
  searchQuery: string;
  viewMode: "list" | "grid";
  isPending: boolean;
  children: (result: WorksResult, isPending: boolean) => ReactNode;
}

interface ErrorState {
  error: Error | null;
  resetKey: string;
}

class WorksErrorBoundary extends Component<
  { children: ReactNode; onRetry: () => void; variant: "list" | "grid"; resetKey: string },
  ErrorState
> {
  state: ErrorState = { error: null, resetKey: "" };

  static getDerivedStateFromProps(
    props: Readonly<{ resetKey: string }>,
    state: ErrorState,
  ): Partial<ErrorState> | null {
    return props.resetKey === state.resetKey ? null : { error: null, resetKey: props.resetKey };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorState> {
    return { error };
  }

  handleRetry = () => {
    this.props.onRetry();
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      return (
        <CollectionStatus variant={this.props.variant} kind="error" onRetry={this.handleRetry} />
      );
    }
    return this.props.children;
  }
}

function Works({ view, searchQuery, isPending, children }: Props) {
  return <>{children(useSuspenseLibraryWorks(view, searchQuery), isPending)}</>;
}

export default function LibraryWorksBoundary(props: Props) {
  const variant = props.viewMode === "grid" ? "grid" : "list";
  const { view } = props;
  const resetKey = folderWorksResetKey(view, props.searchQuery);
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <WorksErrorBoundary resetKey={resetKey} variant={variant} onRetry={reset}>
          <Suspense fallback={<CollectionStatus variant={variant} kind="loading" />}>
            <Works {...props} />
          </Suspense>
        </WorksErrorBoundary>
      )}
    </QueryErrorResetBoundary>
  );
}

import { createElement, type ReactElement, type ReactNode } from "react";
import { render, type RenderOptions } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider, createStore } from "jotai";
import { createBaseQueryClientOptions } from "../../src/shared/api/queryClient";

/** アプリと同じ既定（staleTime 30s など）に、失敗を待たないよう retry:false を重ねた QueryClient */
export function createTestQueryClient(options: { staleTime?: number } = {}): QueryClient {
  const base = createBaseQueryClientOptions();
  return new QueryClient({
    ...base,
    defaultOptions: {
      ...base.defaultOptions,
      queries: {
        ...base.defaultOptions?.queries,
        retry: false,
        ...(options.staleTime !== undefined && { staleTime: options.staleTime }),
      },
      mutations: { retry: false },
    },
  });
}

/** QueryClient と Jotai の Provider をそろえる wrapper。renderHook・render の wrapper に渡す */
export function providersWrapper({
  queryClient = createTestQueryClient(),
  store = createStore(),
}: { queryClient?: QueryClient; store?: ReturnType<typeof createStore> } = {}) {
  return function Providers({ children }: { children: ReactNode }) {
    return createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(JotaiProvider, { store }, children),
    );
  };
}

/** QueryClient と Jotai の Provider つきの render。メニューを持つ部品が useQueryClient を呼ぶテストで使う。wrapper は受けず、中に Provider を置くなら内側が勝つ */
export function renderWithProviders(
  ui: ReactElement,
  {
    queryClient,
    store,
    ...options
  }: Omit<RenderOptions, "queries" | "wrapper"> & {
    queryClient?: QueryClient;
    store?: ReturnType<typeof createStore>;
  } = {},
) {
  return render(ui, { ...options, wrapper: providersWrapper({ queryClient, store }) });
}

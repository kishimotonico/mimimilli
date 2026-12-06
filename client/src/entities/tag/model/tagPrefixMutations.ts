// タグ prefix 定義を変更する操作の mutation hook。必須のキャッシュ更新は hook 定義側の onSuccess が済ませる。
// prefix の定義は作品を変えないので、作品・スマートフォルダーのキャッシュは触らない（ADR-0028）。

import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { invalidateFresh } from "../../../shared/api/invalidateFresh";
import { createTagPrefix, deleteTagPrefix, reorderTagPrefixes, updateTagPrefix } from "../api";
import { TAG_QUERY_KEYS } from "../queryKeys";

/** prefix 定義の一覧と、その候補（`prefixes()` の前方一致で `prefixCandidates()` も含む）を取り直す */
export async function updateCachesAfterTagPrefixChange(queryClient: QueryClient): Promise<void> {
  await invalidateFresh(queryClient, { queryKey: TAG_QUERY_KEYS.prefixes() });
}

export function useCreateTagPrefixMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<typeof createTagPrefix>[0]) => createTagPrefix(input),
    onSuccess: () => updateCachesAfterTagPrefixChange(queryClient),
  });
}

export function useUpdateTagPrefixMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      prefix,
      patch,
    }: {
      prefix: string;
      patch: Parameters<typeof updateTagPrefix>[1];
    }) => updateTagPrefix(prefix, patch),
    onSuccess: () => updateCachesAfterTagPrefixChange(queryClient),
  });
}

/** 全 prefix の順序を一括・アトミックに送る（PUT /tag-prefixes/order）。
 *  隣接2件だけ PATCH で交換する方式は片方だけ失敗すると order が重複したまま残るため採らない */
export function useReorderTagPrefixesMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (order: string[]) => reorderTagPrefixes(order),
    onSuccess: () => updateCachesAfterTagPrefixChange(queryClient),
  });
}

export function useDeleteTagPrefixMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (prefix: string) => deleteTagPrefix(prefix),
    onSuccess: () => updateCachesAfterTagPrefixChange(queryClient),
  });
}

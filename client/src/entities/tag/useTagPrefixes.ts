import { useQuery } from "@tanstack/react-query";
import { listTagPrefixCandidates, listTagPrefixes } from "./api";
import { TAG_QUERY_KEYS } from "./queryKeys";

export function useTagPrefixes() {
  const query = useQuery({
    queryKey: TAG_QUERY_KEYS.prefixes(),
    queryFn: ({ signal }) => listTagPrefixes({ signal }),
  });
  return { tagPrefixes: query.data ?? [], ...query };
}

/** データ中にあって未登録の prefix（ワンクリック登録の候補） */
export function useTagPrefixCandidates() {
  return useQuery({
    queryKey: TAG_QUERY_KEYS.prefixCandidates(),
    queryFn: ({ signal }) => listTagPrefixCandidates({ signal }),
  });
}

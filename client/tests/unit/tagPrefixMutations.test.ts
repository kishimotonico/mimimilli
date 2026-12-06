import { describe, expect, it } from "vitest";
import { updateCachesAfterTagPrefixChange } from "../../src/entities/tag/model/tagPrefixMutations";
import { TAG_QUERY_KEYS } from "../../src/entities/tag/queryKeys";
import { createTestQueryClient } from "../helpers/render";

describe("updateCachesAfterTagPrefixChange", () => {
  it("prefix 定義の一覧と候補を無効化し、ほかのキャッシュは触らない", async () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(TAG_QUERY_KEYS.prefixes(), []);
    queryClient.setQueryData(TAG_QUERY_KEYS.prefixCandidates(), []);
    queryClient.setQueryData(["works", "detail", "w1"], { id: "w1" });

    await updateCachesAfterTagPrefixChange(queryClient);

    expect(queryClient.getQueryState(TAG_QUERY_KEYS.prefixes())?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(TAG_QUERY_KEYS.prefixCandidates())?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(["works", "detail", "w1"])?.isInvalidated).toBe(false);
  });
});

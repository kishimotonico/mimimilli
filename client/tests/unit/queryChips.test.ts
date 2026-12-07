import { EMPTY_QUERY } from "@mimimilli/shared";
import { describe, expect, it } from "vitest";
import { queryChips, removeChip } from "../../src/entities/library/queryChips";
import { nt } from "../helpers/tag";

const query = {
  ...EMPTY_QUERY,
  keyword: [
    { text: "雨", exclude: false },
    { text: "耳かき", exclude: true },
  ],
  tags: { all: [{ kind: "tag" as const, tag: nt("ASMR") }], none: [] },
  bookmarked: true,
};

describe("queryChips", () => {
  it("語ごと・タグの項ごと・欄の値ごとに1つずつ並べる", () => {
    expect(queryChips(query).map((chip) => chip.field)).toEqual([
      "keyword",
      "keyword",
      "tags",
      "bookmarked",
    ]);
    expect(queryChips(EMPTY_QUERY)).toEqual([]);
  });

  it("外すと、そのチップの分だけ検索条件が減る", () => {
    const chips = queryChips(query);
    const withoutWord = removeChip(query, chips[0]!);
    expect(withoutWord.keyword?.map((t) => t.text)).toEqual(["耳かき"]);
    const withoutBookmark = removeChip(query, chips[3]!);
    expect(withoutBookmark.bookmarked).toBeNull();
    expect(withoutBookmark.tags.all).toHaveLength(1);
  });
});

import { EMPTY_QUERY, type SmartFolder } from "@mimimilli/shared";
import { describe, expect, it } from "vitest";
import { chipAddFailure } from "../../src/entities/library/model/chipGuard";
import { viewQuery } from "../../src/entities/library/model/libraryRequest";
import { buildSmartFolder } from "../helpers/smartFolders";
import { nt, nts } from "../helpers/tag";

const folderWithNone: SmartFolder = buildSmartFolder({
  id: "sf-none",
  query: { ...EMPTY_QUERY, tags: { all: [], none: [{ kind: "tag", tag: nt("ASMR") }] } },
});
const route = (patch: Partial<{ folderId: string; selectedTags: string[]; q: string }> = {}) => ({
  folderId: "sf-none",
  selectedTags: nts(patch.selectedTags ?? []),
  q: patch.q ?? "",
  ...(patch.folderId ? { folderId: patch.folderId } : {}),
});

describe("チップを足す操作の事前検査", () => {
  it("定義の除外と同じタグを足す組み合わせは、足さずに理由を返す", () => {
    expect(chipAddFailure(route(), [folderWithNone], nt("ASMR"))).toEqual(expect.any(String));
  });

  it("矛盾しなければ足せる", () => {
    expect(chipAddFailure(route(), [folderWithNone], nt("cv/藤田茜"))).toBeNull();
  });

  it("タグが80個を超える足し方は理由を返す", () => {
    const tags = Array.from({ length: 80 }, (_, i) => `t${i}`);
    expect(chipAddFailure(route({ selectedTags: tags }), [folderWithNone], nt("extra"))).toEqual(
      expect.any(String),
    );
  });

  it("定義が見つからないときは検査しない", () => {
    expect(chipAddFailure(route({ folderId: "x" }), undefined, nt("a"))).toBeNull();
  });
});

describe("viewQuery: 検索語", () => {
  const base = { query: EMPTY_QUERY, selectedTags: [] };

  it("空白区切りは語のAND、引用符は句として1語", () => {
    const words = viewQuery({ ...base, q: "耳かき 雨" });
    const phrase = viewQuery({ ...base, q: '"耳かき 雨"' });
    expect(words.ok && words.query.keyword?.map((t) => t.text)).toEqual(["耳かき", "雨"]);
    expect(phrase.ok && phrase.query.keyword?.map((t) => t.text)).toEqual(["耳かき 雨"]);
  });

  it("語が10を超える検索は理由つきで失敗し、検索語が空なら定義のキーワードを保つ", () => {
    const many = viewQuery({ ...base, q: Array.from({ length: 11 }, (_, i) => `w${i}`).join(" ") });
    expect(many.ok).toBe(false);
    expect(many.ok === false && many.message.length).toBeGreaterThan(0);
    expect(viewQuery({ ...base, q: "" }).ok).toBe(true);
  });
});

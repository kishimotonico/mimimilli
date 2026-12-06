import { describe, expect, it } from "vitest";
import { folderWorksKey } from "../../src/entities/library/model/folderWorksRequest";
import { neighborInCachedWorks } from "../../src/entities/library/model/neighborInCachedWorks";
import { buildWorkListItem, buildWorksPage } from "../helpers/builders";
import { buildWorksView } from "./fixtures/libraryNav";
import { createTestQueryClient } from "../helpers/render";

const view = buildWorksView() as Extract<ReturnType<typeof buildWorksView>, { kind: "works" }>;

function seed(pages: string[][]) {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(folderWorksKey(view, ""), {
    pages: pages.map((ids) =>
      buildWorksPage(ids.map((id) => buildWorkListItem({ id, title: id }))),
    ),
    pageParams: pages.map((_, index) => ({ page: index + 1 })),
  });
  return queryClient;
}

describe("neighborInCachedWorks", () => {
  it("ページをまたいで、次の作品を返す", () => {
    const queryClient = seed([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(neighborInCachedWorks(queryClient, view, "", "b")).toBe("c");
  });

  it("末尾なら前の作品を返す", () => {
    const queryClient = seed([["a", "b"], ["c"]]);
    expect(neighborInCachedWorks(queryClient, view, "", "c")).toBe("b");
  });

  it("複数が消えるときは、消えない作品のうち先頭の消える作品の次（無ければ前）を返す", () => {
    const queryClient = seed([["a", "b", "c", "d"]]);
    expect(neighborInCachedWorks(queryClient, view, "", ["b", "c"])).toBe("d");
    expect(neighborInCachedWorks(queryClient, view, "", ["c", "d"])).toBe("b");
    expect(neighborInCachedWorks(queryClient, view, "", ["a", "b", "c", "d"])).toBeNull();
  });

  it("作品が見つからない、キャッシュが無い、works 以外の一覧のときは null", () => {
    const queryClient = seed([["a", "b"]]);
    expect(neighborInCachedWorks(queryClient, view, "", "x")).toBeNull();
    expect(neighborInCachedWorks(createTestQueryClient(), view, "", "a")).toBeNull();
    expect(
      neighborInCachedWorks(queryClient, { ...view, kind: "value-list" } as never, "", "a"),
    ).toBeNull();
    expect(neighborInCachedWorks(queryClient, null, "", "a")).toBeNull();
  });
});

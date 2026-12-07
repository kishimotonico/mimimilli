import { describe, expect, it } from "vitest";
import {
  DEFAULT_LIBRARY_URL_STATE,
  parseNavigationUrl,
  serializeNavigationUrl,
  type NavigationUrlState,
} from "../../src/entities/navigation/model/navigationUrl";
import { queryOf } from "../helpers/queries";

describe("navigation URL codec", () => {
  it("round-trips a Japanese library group with a tag filter and work", () => {
    const state: NavigationUrlState = {
      mode: "library",
      library: {
        ...DEFAULT_LIBRARY_URL_STATE,
        folderId: "all",
        query: queryOf({ tags: ["cv/水瀬なずな"] }),
        selectedWorkId: "RJ01234567",
      },
    };

    const url = serializeNavigationUrl(state);
    expect(url).toBe(
      "/library/all?work=RJ01234567&tag=cv/%E6%B0%B4%E7%80%AC%E3%81%AA%E3%81%9A%E3%81%AA",
    );
    expect(parseNavigationUrl(url)).toMatchObject({ state, warnings: [] });
  });

  it("preserves multiple Japanese tags without comma ambiguity", () => {
    const state: NavigationUrlState = {
      mode: "library",
      library: {
        ...DEFAULT_LIBRARY_URL_STATE,
        folderId: "all",
        query: queryOf({ tags: ["ASMR", "癒し系"] }),
      },
    };

    const url = serializeNavigationUrl(state);
    expect(url).toBe("/library/all?tag=ASMR&tag=%E7%99%92%E3%81%97%E7%B3%BB");
    expect(parseNavigationUrl(url)).toMatchObject({ state, warnings: [] });
  });

  it("keeps a tag filter on the all folder", () => {
    const state: NavigationUrlState = {
      mode: "library",
      library: {
        ...DEFAULT_LIBRARY_URL_STATE,
        folderId: "all",
        query: queryOf({ tags: ["ASMR"] }),
      },
    };

    const url = serializeNavigationUrl(state);
    expect(url).toBe("/library/all?tag=ASMR");
    expect(parseNavigationUrl(url)).toMatchObject({ state, warnings: [] });
  });

  it("round-trips a real tag literally named year/2025", () => {
    const state: NavigationUrlState = {
      mode: "library",
      library: {
        ...DEFAULT_LIBRARY_URL_STATE,
        folderId: "all",
        query: queryOf({ tags: ["year/2025"] }),
      },
    };

    const url = serializeNavigationUrl(state);
    expect(url).toBe("/library/all?tag=year/2025");
    expect(parseNavigationUrl(url)).toMatchObject({ state, warnings: [] });
  });

  it("round-trips smart folder IDs", () => {
    const state: NavigationUrlState = {
      mode: "library",
      library: { ...DEFAULT_LIBRARY_URL_STATE, folderId: "sf-1234" },
    };

    expect(parseNavigationUrl(serializeNavigationUrl(state))).toMatchObject({
      state,
      warnings: [],
    });
  });

  it("ignores sort= in the URL, since sort lives in the history entry state", () => {
    const result = parseNavigationUrl("/library/all?sort=title-asc");

    expect(result.state).toEqual({
      mode: "library",
      library: DEFAULT_LIBRARY_URL_STATE,
    });
    expect(result.canonicalUrl).toBe("/library/all");
    expect(result.warnings).toEqual([]);
  });

  it("keeps the query fields at parse time even for a grouped folder (the value list filters by them)", () => {
    const result = parseNavigationUrl("/library/by-cv?tag=cv/%E8%97%A4%E7%94%B0%E8%8C%9C&kw=foo");
    expect(result.state).toMatchObject({
      mode: "library",
      library: {
        folderId: "by-cv",
        group: null,
        query: queryOf({ tags: ["cv/藤田茜"], q: "foo" }),
      },
    });
    expect(result.canonicalUrl).toBe("/library/by-cv?kw=foo&tag=cv/%E8%97%A4%E7%94%B0%E8%8C%9C");
  });

  it("keeps the query fields for a folder URL", () => {
    const result = parseNavigationUrl("/library/sf-1?tag=ASMR&kw=foo");
    expect(result.state).toMatchObject({
      mode: "library",
      library: { folderId: "sf-1", query: queryOf({ tags: ["ASMR"], q: "foo" }) },
    });
  });

  it("round-trips a group value via ?group= placed before the query fields", () => {
    const state: NavigationUrlState = {
      mode: "library",
      library: {
        ...DEFAULT_LIBRARY_URL_STATE,
        folderId: "by-cv",
        group: "水瀬なずな",
        query: queryOf({ tags: ["ASMR"] }),
      },
    };
    const url = serializeNavigationUrl(state);
    expect(url).toBe("/library/by-cv?group=%E6%B0%B4%E7%80%AC%E3%81%AA%E3%81%9A%E3%81%AA&tag=ASMR");
    expect(parseNavigationUrl(url)).toMatchObject({ state, warnings: [] });
  });

  it("keeps a tag-kind group value containing slashes", () => {
    const state: NavigationUrlState = {
      mode: "library",
      library: { ...DEFAULT_LIBRARY_URL_STATE, folderId: "by-tag", group: "cv/藤田茜" },
    };
    expect(parseNavigationUrl(serializeNavigationUrl(state))).toMatchObject({
      state,
      warnings: [],
    });
  });

  it("round-trips file segments and a root-relative selection", () => {
    const state: NavigationUrlState = {
      mode: "files",
      files: {
        relPath: ["ASMR", "2026年"],
        selectedRelPath: ["ASMR", "2026年", "作品01.flac"],
      },
    };

    expect(parseNavigationUrl(serializeNavigationUrl(state))).toMatchObject({
      state,
      warnings: [],
    });
  });

  it("canonicalizes the root URL to the default library view", () => {
    expect(parseNavigationUrl("/")).toEqual({
      state: { mode: "library", library: DEFAULT_LIBRARY_URL_STATE },
      canonicalUrl: "/library/all",
      warnings: [],
    });
  });

  it("accepts any folder ID segment without validating existence (not lowercased)", () => {
    const result = parseNavigationUrl("/library/%E6%B0%97%E5%88%86");
    expect(result.state).toEqual({
      mode: "library",
      library: { ...DEFAULT_LIBRARY_URL_STATE, folderId: "気分" },
    });
    expect(result.warnings).toEqual([]);

    expect(parseNavigationUrl("/library/CV").state).toMatchObject({ library: { folderId: "CV" } });
  });

  it("rejects a third path segment", () => {
    const result = parseNavigationUrl("/library/fav/value");
    expect(result.state).toEqual({
      mode: "library",
      library: DEFAULT_LIBRARY_URL_STATE,
    });
    expect(result.warnings[0]).toContain("スマートフォルダーの階層として不正な URL");
  });

  it("rejects paths that can escape or impersonate the configured root", () => {
    const pathResult = parseNavigationUrl("/files/%2Fetc/passwd");
    expect(pathResult.state).toEqual({
      mode: "library",
      library: DEFAULT_LIBRARY_URL_STATE,
    });
    expect(pathResult.warnings[0]).toContain("安全でないパス segment");

    const selectionResult = parseNavigationUrl("/files/library?sel=%2Fetc%2Fpasswd");
    expect(selectionResult.state).toEqual({
      mode: "files",
      files: { relPath: ["library"], selectedRelPath: null },
    });
    expect(selectionResult.warnings).toEqual([
      "root 相対でない選択パスを拒否しました: /etc/passwd",
    ]);
  });

  it("round-trips a keyword via kw=, writing a space as %20 and + as %2B", () => {
    const state: NavigationUrlState = {
      mode: "library",
      library: { ...DEFAULT_LIBRARY_URL_STATE, query: queryOf({ q: '耳かき "a+b"' }) },
    };

    const url = serializeNavigationUrl(state);
    expect(url).toBe("/library/all?kw=%E8%80%B3%E3%81%8B%E3%81%8D%20a%2Bb");
    expect(parseNavigationUrl(url)).toMatchObject({ state, warnings: [] });
  });

  it("omits the query fields from the URL when the query is null (as saved)", () => {
    const url = serializeNavigationUrl({
      mode: "library",
      library: { ...DEFAULT_LIBRARY_URL_STATE, query: null },
    });
    expect(url).toBe("/library/all");
  });

  it("drops the whole query with a warning when a reserved @ tag is in it (old pseudo-tags too)", () => {
    for (const tag of ["%40unknown%2F2024", "%40year%2F2023"]) {
      const result = parseNavigationUrl(
        `/library/all?tag=${tag}&tag=cv/%E8%97%A4%E7%94%B0%E8%8C%9C`,
      );

      expect(result.state).toEqual({
        mode: "library",
        library: { ...DEFAULT_LIBRARY_URL_STATE, folderId: "all", query: null },
      });
      expect(result.warnings).toHaveLength(1);
    }
  });

  it("round-trips the full-screen work detail route", () => {
    const state: NavigationUrlState = { mode: "workPage", workId: "RJ01234567" };

    const url = serializeNavigationUrl(state);
    expect(url).toBe("/work/RJ01234567");
    expect(parseNavigationUrl(url)).toMatchObject({ state, warnings: [] });
  });

  it("rejects a work detail URL missing the work id", () => {
    const result = parseNavigationUrl("/work");

    expect(result.state).toEqual({
      mode: "library",
      library: DEFAULT_LIBRARY_URL_STATE,
    });
    expect(result.warnings[0]).toContain("作品ページの階層として不正な URL");
  });

  it("/now-playing は存在しない画面として扱い、ライブラリへ戻す", () => {
    const result = parseNavigationUrl("/now-playing");
    expect(result.state).toMatchObject({ mode: "library" });
    expect(result.warnings).toHaveLength(1);
  });
});

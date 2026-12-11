// Ctrl+K のパレット（ADR-0049）。候補の出し直し・行ごとの動き・変換中のキーを、実際のナビゲーションを通して確かめる。
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { LibraryLookupResponse, NormalizedTag, Playlist, TagPath } from "@mimimilli/shared";
import { buildPlaylist } from "../helpers/playlists";
import AppModals from "../../src/app/ui/AppModals";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { appRouteAtom } from "../../src/entities/navigation/model/appRouteStore";
import { activeModalAtom } from "../../src/shared/model/activeModalAtom";
import { mockApi } from "../helpers/api";
import { buildWorkListItem, buildWorksPage } from "../helpers/builders";
import { clearPendingOps, pendingWrites, seedLibraryRoute } from "../helpers/route";
import { createTestQueryClient } from "../helpers/render";
import { createSmartFolderQueryClient } from "../helpers/smartFolders";

// AppModals は lazy で読むので、最初のテストが読み込みで待たされないよう先に読み込んでおく
beforeAll(async () => {
  await import("../../src/features/palette/ui/CommandPalette");
});

const toastError = vi.hoisted(() => vi.fn());
vi.mock("../../src/shared/ui/useToast", () => ({
  useToast: () => ({ show: vi.fn(), error: toastError, dismiss: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  toastError.mockClear();
});

const tag = (value: string) => value as NormalizedTag;
const LOOKUP: LibraryLookupResponse = {
  under: null,
  tags: [{ tag: tag("耳かき"), count: 88 }],
  works: [{ id: "w-1", title: "おやすみ前の耳かき", rjCode: "RJ01088120" }],
};

function gate() {
  let release: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

interface Options {
  folderId?: string;
  group?: string | null;
  lookup?: (q: string) => LibraryLookupResponse | Promise<LibraryLookupResponse> | "fail";
  /** スマートフォルダー一覧が読み込めないまま（読み込み中）にする */
  foldersPending?: boolean;
  playlists?: Playlist[];
}

function renderPalette({
  folderId = "fav",
  group = null,
  lookup = () => LOOKUP,
  foldersPending = false,
  playlists = [],
}: Options = {}) {
  const lookups: string[] = [];
  const api = mockApi({
    "GET /api/tag-prefixes": [],
    "GET /api/playlists": playlists,
    ...(foldersPending ? { "GET /api/smart-folders": () => new Promise<never>(() => {}) } : {}),
    "GET /api/library/lookup": async (request) => {
      const q = request.url.searchParams.get("q")!;
      lookups.push(q);
      const result = await lookup(q);
      if (result === "fail") throw new Error("failed");
      return result;
    },
    "POST /api/library/works": (request) => {
      const body = request.body as { limit: number; sort: string };
      return body.sort === "last-played"
        ? buildWorksPage([
            buildWorkListItem({
              id: "r-1",
              title: "最近の作品",
              lastPlayedAt: "2026-01-01T00:00:00Z",
            }),
            buildWorkListItem({ id: "r-2", title: "未再生", lastPlayedAt: null }),
          ])
        : { ...buildWorksPage([]), total: 7 };
    },
    "POST /api/library/groups": [],
  });
  const store = createStore();
  seedLibraryRoute(store, { folderId, group, query: null });
  const queryClient = foldersPending ? createTestQueryClient() : createSmartFolderQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <JotaiProvider store={store}>
        <LibraryNavigationProvider>
          <AppModals
            lastScanTime={null}
            onChangeFolder={vi.fn()}
            onExport={vi.fn()}
            onOpenFiles={vi.fn()}
            onOpenWorkPage={vi.fn()}
          />
        </LibraryNavigationProvider>
      </JotaiProvider>
    </QueryClientProvider>,
  );
  act(() => store.set(activeModalAtom, { kind: "palette" }));
  clearPendingOps(store);
  return { store, api, lookups, queryClient };
}

const input = () => screen.findByRole("textbox", { name: "検索" });
const rowTexts = () =>
  [...document.querySelectorAll(".mll-pal__h, .mll-pal__it")].map((element) =>
    element.className.includes("mll-pal__h") ? `#${element.textContent}` : element.textContent,
  );
const active = () => document.querySelector(".mll-pal__it[data-highlighted]")?.textContent;
const routeOf = (store: ReturnType<typeof createStore>) => store.get(libraryRouteAtom);

describe("パレットを開いたとき", () => {
  it("何も打っていなければ、ビュー（サイドバーの順に5件）と最近再生（再生したものだけ）を出す", async () => {
    const { api } = renderPalette();
    await input();

    await waitFor(() => expect(rowTexts()).toContain("最近の作品"));
    expect(rowTexts()).toEqual([
      "#ビュー",
      "すべて",
      "ランダム",
      "最近再生",
      "最近追加",
      "お気に入り",
      "#最近再生",
      "最近の作品",
    ]);
    expect(api.requestsTo("POST /api/library/works")[0]!.body).toMatchObject({
      sort: "last-played",
      limit: 5,
    });
    await waitFor(() => expect(active()).toBe("すべて"));
    expect(document.activeElement).toBe(await input());
  });
});

describe("候補の出し直し", () => {
  it("打つのが止まって 120ms で、除外でない最後の語を引き、ビュー → タグ → 作品 → 一覧を絞る の順に1度に出す", async () => {
    const { lookups } = renderPalette();
    const user = userEvent.setup();
    await user.type(await input(), "耳かき -雨");

    await waitFor(() => expect(rowTexts()).toContain("#一覧を絞る"));
    expect(lookups).toEqual(["耳かき"]);
    expect(rowTexts()).toEqual([
      "#タグ",
      "耳かき88",
      "#作品",
      "おやすみ前の耳かきRJ01088120",
      "#一覧を絞る",
      "『耳かき -雨』で絞るお気に入り7 件",
    ]);
    await waitFor(() => expect(active()).toBe("耳かき88"));
  });

  it("口の結果がそろうまでは前の候補を薄く出したままにし、そろったら1度に差し替えて選択を先頭へ戻す", async () => {
    const held = gate();
    const { lookups } = renderPalette({
      lookup: async (q) => {
        if (q === "囁き") await held.promise;
        return LOOKUP;
      },
    });
    const user = userEvent.setup();
    const field = await input();
    await user.type(field, "耳かき");
    await waitFor(() => expect(rowTexts()).toContain("耳かき88"));
    await user.keyboard("{ArrowDown}");
    expect(active()).toBe("おやすみ前の耳かきRJ01088120");

    await user.clear(field);
    await user.type(field, "囁き");
    await waitFor(() => expect(lookups).toContain("囁き"));
    expect(rowTexts()).toContain("耳かき88");
    expect(document.querySelector(".mll-pal__bd")).toHaveClass("is-stale");

    held.release();
    await waitFor(() => expect(document.querySelector(".mll-pal__bd")).not.toHaveClass("is-stale"));
    expect(active()).toBe("耳かき88");
  });

  it("引けなかったときは、ビューだけを出して「候補を取得できませんでした」と知らせる", async () => {
    renderPalette({ lookup: () => "fail" });
    await userEvent.setup().type(await input(), "お気");

    expect(await screen.findByText("候補を取得できませんでした")).toBeInTheDocument();
    expect(rowTexts()).toContain("お気に入り");
  });
});

describe("行の Enter・Ctrl+Enter", () => {
  it("タグの Enter は「すべて」＋そのタグ。パレットは閉じ、履歴を1つ積む", async () => {
    const { store } = renderPalette();
    const user = userEvent.setup();
    await user.type(await input(), "耳かき");
    await waitFor(() => expect(active()).toBe("耳かき88"));

    await user.keyboard("{Enter}");

    await waitFor(() => expect(store.get(activeModalAtom)).toBeNull());
    expect(routeOf(store)).toMatchObject({
      folderId: "all",
      query: { tags: { all: [{ kind: "tag", tag: "耳かき" }] } },
    });
    expect(pendingWrites(store)).toEqual(["push"]);
  });

  it("タグの Ctrl+Enter は、保持しているライブラリに足す。足元に行き先の名前を出す", async () => {
    const { store } = renderPalette({ folderId: "fav" });
    const user = userEvent.setup();
    await user.type(await input(), "耳かき");
    await waitFor(() => expect(active()).toBe("耳かき88"));
    expect(screen.getByText(/に足す/)).toHaveTextContent("『お気に入り』に足す");

    await user.keyboard("{Control>}{Enter}{/Control}");

    await waitFor(() => expect(store.get(activeModalAtom)).toBeNull());
    expect(routeOf(store).folderId).toBe("fav");
    expect(routeOf(store).query?.tags.all).toEqual([{ kind: "tag", tag: "耳かき" }]);
  });

  it("作品行の Enter は作品ページへ", async () => {
    const { store } = renderPalette();
    const user = userEvent.setup();
    await user.type(await input(), "耳かき");
    await waitFor(() => expect(rowTexts()).toContain("おやすみ前の耳かきRJ01088120"));
    await user.keyboard("{ArrowDown}{Enter}");

    await waitFor(() =>
      expect(store.get(appRouteAtom)).toMatchObject({ mode: "workPage", workId: "w-1" }),
    );
  });

  it("ビューの行の Enter はそのビューを開く（保存どおりで入り直す）", async () => {
    const { store } = renderPalette({ folderId: "all" });
    const user = userEvent.setup();
    await user.type(await input(), "エラ");
    await waitFor(() => expect(active()).toBe("エラー"));

    await user.keyboard("{Enter}");

    await waitFor(() => expect(store.get(activeModalAtom)).toBeNull());
    expect(routeOf(store).folderId).toBe("error");
  });

  it("プレイリストは非表示のものも出し（右に「非表示」）、Enter でその画面を開く", async () => {
    const hidden = buildPlaylist({
      id: "00000000-0000-4000-8000-0000000000aa",
      name: "寝落ち用",
      hidden: true,
    });
    const { store } = renderPalette({
      playlists: [
        buildPlaylist({ id: "00000000-0000-4000-8000-0000000000bb", name: "寝る前" }),
        hidden,
      ],
    });
    const user = userEvent.setup();
    await user.type(await input(), "寝");
    await waitFor(() => expect(rowTexts()).toContain("#プレイリスト"));
    expect(
      rowTexts().slice(rowTexts().indexOf("#プレイリスト"), rowTexts().indexOf("#タグ")),
    ).toEqual(["#プレイリスト", "寝る前", "寝落ち用非表示"]);

    await user.keyboard("{ArrowDown}{Enter}");

    await waitFor(() => expect(store.get(activeModalAtom)).toBeNull());
    expect(store.get(appRouteAtom)).toMatchObject({ mode: "playlist", playlistId: hidden.id });
  });

  it("パターン（cv/*）の行が先頭に付き、Enter で「すべて」＋そのパターンになる", async () => {
    const { store } = renderPalette({
      lookup: () => ({
        under: { path: "cv" as TagPath, count: 12 },
        tags: [{ tag: tag("cv/霧島レイ"), count: 3 }],
        works: [],
      }),
    });
    const user = userEvent.setup();
    await user.type(await input(), "cv");
    await waitFor(() => expect(rowTexts()).toContain("#タグ"));
    expect(rowTexts().slice(0, 4)).toEqual([
      "#ビュー",
      "CV別",
      "#タグ",
      "cv/*cv/ で始まるタグすべて12",
    ]);
    await user.keyboard("{ArrowDown}");
    expect(active()).toBe("cv/*cv/ で始まるタグすべて12");

    await user.keyboard("{Enter}");

    await waitFor(() => expect(store.get(activeModalAtom)).toBeNull());
    expect(routeOf(store)).toMatchObject({
      folderId: "all",
      query: { tags: { all: [{ kind: "under", path: "cv" }] } },
    });
  });
});

describe("そろうまでの Enter", () => {
  it("出し直しの待ち中の Enter は、そろうのを待って新しい先頭を開く", async () => {
    const held = gate();
    const { store } = renderPalette({
      lookup: async () => {
        await held.promise;
        return LOOKUP;
      },
    });
    const user = userEvent.setup();
    await user.type(await input(), "耳かき");
    await user.keyboard("{Enter}");

    expect(routeOf(store).folderId).toBe("fav");
    expect(store.get(activeModalAtom)).toEqual({ kind: "palette" });

    held.release();
    await waitFor(() => expect(store.get(activeModalAtom)).toBeNull());
    expect(routeOf(store)).toMatchObject({
      folderId: "all",
      query: { tags: { all: [{ kind: "tag", tag: "耳かき" }] } },
    });
  });
});

describe("閉じたあとの保留中の Enter", () => {
  it("更新待ちの間に Enter → Esc と押してから応答を返しても、遷移しない", async () => {
    const held = gate();
    const { store, lookups, queryClient } = renderPalette({
      lookup: async () => {
        await held.promise;
        return LOOKUP;
      },
    });
    const user = userEvent.setup();
    await user.type(await input(), "耳かき");
    await waitFor(() => expect(lookups).toContain("耳かき"));
    await user.keyboard("{Enter}");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(store.get(activeModalAtom)).toBeNull());

    held.release();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    await act(async () => {});

    expect(routeOf(store).folderId).toBe("fav");
    expect(pendingWrites(store)).toEqual([]);
  });
});

describe("一覧を絞る", () => {
  it("「耳かき -雨」で、保持しているライブラリのキーワードを置き換える（履歴を1つ積む）", async () => {
    const { store } = renderPalette({ folderId: "fav" });
    const user = userEvent.setup();
    await user.type(await input(), "耳かき -雨");
    await waitFor(() => expect(rowTexts()).toContain("#一覧を絞る"));
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(active()).toMatch(/^『耳かき -雨』で絞る/);

    await user.keyboard("{Enter}");

    await waitFor(() => expect(store.get(activeModalAtom)).toBeNull());
    expect(routeOf(store).folderId).toBe("fav");
    expect(routeOf(store).query?.keyword).toEqual([
      { text: "耳かき", exclude: false },
      { text: "雨", exclude: true },
    ]);
    expect(pendingWrites(store)).toEqual(["push"]);
  });

  it("値一覧からは、「すべて」を絞る（右の行き先も「すべて」）", async () => {
    const { store } = renderPalette({
      folderId: "by-cv",
      group: null,
      lookup: () => ({ under: null, tags: [], works: [] }),
    });
    const user = userEvent.setup();
    await user.type(await input(), "耳かき");
    await waitFor(() => expect(rowTexts()).toEqual(["#一覧を絞る", "『耳かき』で絞るすべて7 件"]));
    expect(active()).toMatch(/^『耳かき』で絞る/);

    await user.keyboard("{Enter}");

    await waitFor(() => expect(store.get(activeModalAtom)).toBeNull());
    expect(routeOf(store)).toMatchObject({ folderId: "all", group: null });
    expect(routeOf(store).query?.keyword).toEqual([{ text: "耳かき", exclude: false }]);
  });
});

describe("日本語入力", () => {
  it("変換中の Enter・矢印は何もせず、確定したあとは待たずに引き直す。確定の Enter では選ばない", async () => {
    const { store, lookups } = renderPalette();
    const field = await input();
    await waitFor(() => expect(active()).toBe("すべて"));

    fireEvent.compositionStart(field);
    fireEvent.change(field, { target: { value: "みみかき" } });
    fireEvent.keyDown(field, { key: "ArrowDown", isComposing: true, keyCode: 229 });
    fireEvent.keyDown(field, { key: "Enter", isComposing: true, keyCode: 229 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    expect(lookups).toEqual([]);
    expect(active()).toBe("すべて");
    expect(store.get(activeModalAtom)).toEqual({ kind: "palette" });
    expect(routeOf(store).folderId).toBe("fav");

    fireEvent.compositionEnd(field);
    await waitFor(() => expect(lookups).toEqual(["みみかき"]));
    expect(store.get(activeModalAtom)).toEqual({ kind: "palette" });
  });
});

describe("選択を保つ・戻す", () => {
  it("同じ語のまま中身が新しくなっても選んでいる行を保ち、その行が消えたときだけ先頭へ戻る", async () => {
    let round = 0;
    const { queryClient } = renderPalette({
      lookup: () => {
        round += 1;
        return round === 1 ? LOOKUP : { under: null, tags: LOOKUP.tags, works: [] };
      },
    });
    const user = userEvent.setup();
    await user.type(await input(), "耳かき");
    await waitFor(() => expect(rowTexts()).toContain("おやすみ前の耳かきRJ01088120"));
    await user.keyboard("{ArrowDown}");
    expect(active()).toBe("おやすみ前の耳かきRJ01088120");

    // 裏の無効化（作品の変更など）で、同じ語のまま取り直す。2回目の lookup は作品を返さないので、選んでいた作品の行が消える
    await act(() => queryClient.invalidateQueries({ queryKey: ["libraryWorks"] }));
    await waitFor(() => expect(round).toBe(2));
    await waitFor(() => expect(rowTexts()).not.toContain("おやすみ前の耳かきRJ01088120"));
    // 選んでいた作品の行が消えたので、先頭（タグ）へ戻る
    await waitFor(() => expect(active()).toBe("耳かき88"));
  });

  it("同じ語のまま中身が新しくなっても、選んでいる行が残っていれば動かさない", async () => {
    let round = 0;
    const { queryClient } = renderPalette({
      lookup: () => {
        round += 1;
        return round === 1
          ? LOOKUP
          : { ...LOOKUP, tags: [{ tag: tag("耳かき新"), count: 1 }, ...LOOKUP.tags] };
      },
    });
    const user = userEvent.setup();
    await user.type(await input(), "耳かき");
    await waitFor(() => expect(rowTexts()).toContain("おやすみ前の耳かきRJ01088120"));
    await user.keyboard("{ArrowDown}");

    await act(() => queryClient.invalidateQueries({ queryKey: ["libraryWorks"] }));
    await waitFor(() => expect(rowTexts()).toContain("耳かき新1"));

    expect(active()).toBe("おやすみ前の耳かきRJ01088120");
  });
});

describe("一覧を読み込む前・絞れない語", () => {
  it("一覧を読み込む前は、ビューが「読み込み中」になり、「一覧を絞る」は無効で Enter でも絞らない", async () => {
    const { store } = renderPalette({ foldersPending: true });
    const user = userEvent.setup();
    await user.type(await input(), "耳かき");
    await waitFor(() => expect(rowTexts()).toContain("#一覧を絞る"));

    expect(document.querySelector(".mll-pal__note")).toHaveTextContent("読み込み中");
    const narrow = [...document.querySelectorAll(".mll-pal__it")].find((element) =>
      element.textContent?.includes("で絞る"),
    )!;
    expect(narrow).toHaveAttribute("data-disabled");
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

    expect(store.get(activeModalAtom)).toEqual({ kind: "palette" });
    expect(toastError).not.toHaveBeenCalled();
  });

  it("絞れない語の並び（11語）で絞ると、理由をトーストで知らせ、パレットは開いたまま", async () => {
    const { store } = renderPalette({ lookup: () => ({ under: null, tags: [], works: [] }) });
    const user = userEvent.setup();
    const words = Array.from({ length: 11 }, (_, index) => `w${index}`).join(" ");
    await user.type(await input(), words);
    await waitFor(() => expect(rowTexts()).toContain("#一覧を絞る"));

    await user.keyboard("{Enter}");

    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(store.get(activeModalAtom)).toEqual({ kind: "palette" });
    expect(routeOf(store).query).toBeNull();
  });
});

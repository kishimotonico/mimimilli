import { afterEach, describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { smartFolderDialogAtom } from "../../src/features/library/model/atoms";
import { LibraryNavigationProvider } from "../../src/entities/library/ui/LibraryNavigationProvider";
import SmartFolderDialogHost from "../../src/features/library/ui/SmartFolderDialogHost";
import { apiError, mockApi } from "../helpers/api";
import { settle } from "../helpers/settle";
import { pressBackdrop, pressEscape } from "./dialogTestUtils";
import { buildTagPrefix } from "../helpers/builders";
import { libraryRouteAtom } from "../../src/entities/library/model/navigationAtoms";
import { appRouteAtom, openFocusModeAtom } from "../../src/entities/navigation/model/appRouteStore";
import {
  buildSmartFolder,
  createSmartFolderQueryClient,
  defaultSmartFolders,
  queryOfCondition,
  sortOf,
} from "../helpers/smartFolders";
import { ALL_SMART_FOLDER_ID, EMPTY_QUERY, type SmartFolder } from "@mimimilli/shared";

afterEach(cleanup);

describe("SmartFolderDialogHost", () => {
  it("サイドバーが無くても、atom に入れた保存のダイアログを出し、入れる前は出さない", async () => {
    mockApi({ "GET /api/tag-prefixes": [] });
    const store = createStore();
    render(
      <Provider store={store}>
        <QueryClientProvider client={createSmartFolderQueryClient()}>
          <LibraryNavigationProvider>
            <SmartFolderDialogHost />
          </LibraryNavigationProvider>
        </QueryClientProvider>
      </Provider>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    act(() => {
      store.set(smartFolderDialogAtom, {
        kind: "save",
        draft: {
          name: "雨",
          query: { ...EMPTY_QUERY, keyword: [{ text: "雨", exclude: false }] },
          sort: null,
          groupBy: null,
          groupSort: null,
        },
      });
    });
    expect(await screen.findByRole("dialog", { name: "検索を保存" })).toBeInTheDocument();
    expect(screen.getByLabelText("名前")).toHaveValue("雨");
  });
});

const folderA = buildSmartFolder({ id: "sf-00000000-0000-4000-8000-00000000000a", name: "甲" });
const folderB = buildSmartFolder({ id: "sf-00000000-0000-4000-8000-00000000000b", name: "乙" });
const draft = {
  name: "雨",
  query: EMPTY_QUERY,
  sort: sortOf("title-asc"),
  groupBy: null,
  groupSort: null,
};

function renderHost(folders: SmartFolder[] = [...defaultSmartFolders(), folderA, folderB]) {
  const store = createStore();
  render(
    <Provider store={store}>
      <QueryClientProvider client={createSmartFolderQueryClient(folders)}>
        <LibraryNavigationProvider>
          <SmartFolderDialogHost />
        </LibraryNavigationProvider>
      </QueryClientProvider>
    </Provider>,
  );
  return store;
}

async function choose(
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  option: string | RegExp,
) {
  await user.click(screen.getByRole("combobox", { name: label }));
  await user.click(await screen.findByRole("option", { name: option }));
  await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
}

function gate() {
  let release: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

describe("作成の保存中に移った画面", () => {
  it("保存中に層を開いたら、作ったあとも層と画面を動かさない", async () => {
    const held = gate();
    mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), folderA],
      "POST /api/smart-folders": async () => {
        await held.promise;
        return { ...folderA };
      },
    });
    const store = renderHost();
    const user = userEvent.setup();
    const before = store.get(libraryRouteAtom).folderId;

    act(() => store.set(smartFolderDialogAtom, { kind: "save", draft }));
    await user.click(await screen.findByRole("button", { name: "保存" }));
    act(() => store.set(openFocusModeAtom));

    held.release();
    await act(async () => {
      await held.promise;
    });

    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
    expect(store.get(appRouteAtom).layer).not.toBeNull();
    expect(store.get(libraryRouteAtom).folderId).toBe(before);
  });

  it("画面を動かさなかったときは、作ったフォルダーを開く", async () => {
    mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), folderA],
      "POST /api/smart-folders": () => ({ ...folderA }),
    });
    const store = renderHost();
    const user = userEvent.setup();

    act(() => store.set(smartFolderDialogAtom, { kind: "save", draft }));
    await user.click(await screen.findByRole("button", { name: "保存" }));

    await waitFor(() => expect(store.get(libraryRouteAtom).folderId).toBe(folderA.id));
  });
});

describe("作成のあとの一覧の再取得が失敗したとき", () => {
  it("新しいフォルダーを開いたまま「すべて」へ戻さない", async () => {
    mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": () => apiError(500, "internal", "失敗"),
      "POST /api/smart-folders": () => ({ ...folderA }),
    });
    const store = renderHost(defaultSmartFolders());
    const user = userEvent.setup();

    act(() => store.set(smartFolderDialogAtom, { kind: "save", draft }));
    await user.click(await screen.findByRole("button", { name: "保存" }));

    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
    await settle();
    expect(store.get(libraryRouteAtom).folderId).toBe(folderA.id);
  });
});

describe("保存中のダイアログ", () => {
  it("×・キャンセル・Esc では閉じられず、保存が終わったら閉じる", async () => {
    const held = gate();
    mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), folderA],
      "PATCH /api/smart-folders/:id": async () => {
        await held.promise;
        return { ...folderA };
      },
    });
    const store = renderHost();
    const user = userEvent.setup();

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder: folderA }));
    await user.type(await screen.findByRole("textbox", { name: "名前" }), "改");
    await user.click(screen.getByRole("button", { name: "保存" }));

    expect(screen.getByRole("button", { name: "キャンセル" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "閉じる" })).toBeDisabled();
    await pressEscape();
    expect(store.get(smartFolderDialogAtom)).not.toBeNull();

    held.release();
    await act(async () => {
      await held.promise;
    });
    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
  });

  it("保存中でなければ Esc で閉じる", async () => {
    mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), folderA],
    });
    const store = renderHost();

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder: folderA }));
    await screen.findByRole("textbox", { name: "名前" });
    await pressEscape();
    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
  });

  it("名前が空（空白だけを含む）のあいだは保存できず、入れると保存できる", async () => {
    mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), folderA],
    });
    const store = renderHost();
    const user = userEvent.setup();

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder: folderA }));
    const name = await screen.findByRole("textbox", { name: "名前" });
    expect(screen.getByRole("button", { name: "保存" })).toBeEnabled();

    await user.clear(name);
    expect(screen.getByRole("button", { name: "保存" })).toBeDisabled();
    await user.type(name, "   ");
    expect(screen.getByRole("button", { name: "保存" })).toBeDisabled();
    await user.type(name, "丙");
    expect(screen.getByRole("button", { name: "保存" })).toBeEnabled();
  });

  it("名前だけ変えたら名前だけを送り、変更が無ければ何も送らず閉じる", async () => {
    const api = mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), folderA],
      "PATCH /api/smart-folders/:id": () => ({ ...folderA, name: `${folderA.name}改` }),
    });
    const store = renderHost();
    const user = userEvent.setup();

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder: folderA }));
    await user.click(await screen.findByRole("button", { name: "保存" }));
    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.requestsTo("PATCH /api/smart-folders/:id")).toHaveLength(0);

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder: folderA }));
    await user.type(await screen.findByRole("textbox", { name: "名前" }), "改");
    await user.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
    expect(api.requestsTo("PATCH /api/smart-folders/:id")[0]?.body).toEqual({
      name: `${folderA.name}改`,
    });
  });
});

describe("保存中の入力欄", () => {
  const grouped = buildSmartFolder({
    id: "sf-00000000-0000-4000-8000-0000000000c2",
    name: "年別",
    groupBy: { kind: "addedYear" },
    groupSort: "name-desc",
    query: { ...EMPTY_QUERY, bookmarked: true },
  });

  it("保存を待つ間は名前・条件の削除・グループ分け・2つの並びを操作できず、失敗したら同じ下書きで再開できる", async () => {
    const held = gate();
    mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), grouped],
      "PATCH /api/smart-folders/:id": async () => {
        await held.promise;
        return apiError(409, "conflict", "競合しました");
      },
    });
    const store = renderHost([...defaultSmartFolders(), grouped]);
    const user = userEvent.setup();

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder: grouped }));
    const name = await screen.findByLabelText("名前");
    await user.clear(name);
    await user.type(name, "新しい名前");
    await user.click(screen.getByRole("button", { name: "保存" }));

    expect(screen.getByLabelText("名前")).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: "お気に入りを外す" })).toBeNull();
    expect(
      within(screen.getByRole("radiogroup", { name: "お気に入り" })).getByRole("radio", {
        name: "あり",
      }),
    ).toBeDisabled();
    expect(screen.getByLabelText("グループ分け")).toBeDisabled();
    expect(screen.getByLabelText("追加年のソート")).toBeDisabled();
    expect(screen.getByLabelText("作品のソート")).toBeDisabled();

    held.release();
    await waitFor(() => expect(screen.getByLabelText("名前")).not.toHaveAttribute("readonly"));
    expect(screen.getByLabelText("名前")).toHaveValue("新しい名前");
    expect(screen.getByLabelText("追加年のソート")).toBeEnabled();
    expect(store.get(smartFolderDialogAtom)).not.toBeNull();
  });
});

describe("保存中の操作", () => {
  const cases = [
    { by: "保存ボタンのクリック", start: "button" },
    { by: "名前での Enter", start: "name" },
  ] as const;

  it.each(cases)(
    "$by で保存すると、保存中は編集できず二重に保存されない。失敗してもフォーカスはダイアログ内に残る",
    async ({ start }) => {
      const held = gate();
      const api = mockApi({
        "GET /api/tag-prefixes": [],
        "GET /api/smart-folders": [...defaultSmartFolders(), folderA],
        "PATCH /api/smart-folders/:id": async () => {
          await held.promise;
          return apiError(409, "conflict", "競合しました");
        },
      });
      const store = renderHost();
      const user = userEvent.setup();

      act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder: folderA }));
      const name = await screen.findByRole("textbox", { name: "名前" });
      await user.type(name, "改");
      const saveButton = screen.getByRole("button", { name: "保存" });
      if (start === "button") await user.click(saveButton);
      else await user.keyboard("{Enter}");
      expect(name).toHaveAttribute("readonly");
      expect(saveButton).not.toHaveAttribute("disabled");
      expect(saveButton).toHaveAttribute("aria-disabled", "true");

      await user.type(name, "x");
      await user.click(saveButton);
      await user.keyboard("{Enter}");
      expect(name).toHaveValue(`${folderA.name}改`);

      held.release();
      await waitFor(() => expect(name).not.toHaveAttribute("readonly"));
      expect(api.requestsTo("PATCH /api/smart-folders/:id")).toHaveLength(1);
      expect(screen.getByRole("dialog")).toContainElement(document.activeElement as HTMLElement);
    },
  );
});

describe("セレクト", () => {
  it("値が空の「既定なし」を選んで保存すると、並びは null で保存される", async () => {
    const api = mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), folderA],
      "PATCH /api/smart-folders/:id": () => ({ ...folderA, sort: null }),
    });
    const store = renderHost();
    const user = userEvent.setup();

    act(() =>
      store.set(smartFolderDialogAtom, {
        kind: "edit",
        folder: { ...folderA, sort: sortOf("title-asc") },
      }),
    );
    const sort = await screen.findByRole("combobox", { name: "既定のソート" });
    expect(sort).toHaveTextContent("タイトル（A→Z）");

    await choose(user, "既定のソート", /^既定なし/);
    expect(sort).toHaveTextContent("既定なし（引き継ぐ）");
    await user.click(sort);
    expect(await screen.findByRole("option", { name: /^既定なし/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("option")).toBeNull());

    await user.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
    expect(api.requestsTo("PATCH /api/smart-folders/:id")[0]?.body).toEqual({ sort: null });
  });

  it("閉じたトリガーの Home・← でも、値が空の選択肢へ戻れる", async () => {
    mockApi({ "GET /api/tag-prefixes": [] });
    const store = renderHost();
    const user = userEvent.setup();

    act(() =>
      store.set(smartFolderDialogAtom, {
        kind: "edit",
        folder: { ...folderA, sort: sortOf("title-asc") },
      }),
    );
    const sort = await screen.findByRole("combobox", { name: "既定のソート" });
    act(() => sort.focus());

    await user.keyboard("{Home}");
    expect(sort).toHaveTextContent("既定なし（引き継ぐ）");
    await user.keyboard("{ArrowRight}");
    expect(sort).toHaveTextContent("追加日（新しい順）");
    await user.keyboard("{ArrowLeft}");
    expect(sort).toHaveTextContent("既定なし（引き継ぐ）");
  });

  it("セレクトを開いたまま backdrop を押すとセレクトだけ閉じてトリガーへ戻り、もう一度押すとダイアログが閉じる", async () => {
    mockApi({ "GET /api/tag-prefixes": [] });
    const store = renderHost();
    const user = userEvent.setup();

    act(() =>
      store.set(smartFolderDialogAtom, {
        kind: "edit",
        folder: { ...folderA, sort: sortOf("title-asc") },
      }),
    );
    const sort = await screen.findByRole("combobox", { name: "既定のソート" });
    await user.click(sort);
    await screen.findAllByRole("option");

    await pressBackdrop();
    await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(sort).toHaveFocus();

    await pressBackdrop();
    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
  });

  it("Esc は一段ずつ閉じる。セレクトを閉じてもフォーカスは body を経由せずトリガーへ戻り、次の Esc でダイアログが閉じる", async () => {
    mockApi({ "GET /api/tag-prefixes": [] });
    const store = renderHost();
    const user = userEvent.setup();

    act(() =>
      store.set(smartFolderDialogAtom, {
        kind: "edit",
        folder: { ...folderA, sort: sortOf("title-asc") },
      }),
    );
    const sort = await screen.findByRole("combobox", { name: "既定のソート" });
    await user.click(sort);
    await screen.findAllByRole("option");

    const trail: Array<Element | null> = [];
    const onFocusOut = (event: FocusEvent) => trail.push(event.relatedTarget as Element | null);
    document.addEventListener("focusout", onFocusOut, true);
    try {
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(sort).toHaveFocus();
      expect(trail.length).toBeGreaterThan(0);
      expect(trail.every((target) => target === sort)).toBe(true);

      await user.keyboard("{Escape}");
      await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
    } finally {
      document.removeEventListener("focusout", onFocusOut, true);
    }
  });
});

describe("グループ分けがあるときの並びの欄", () => {
  const grouped = buildSmartFolder({
    id: "sf-00000000-0000-4000-8000-0000000000c1",
    name: "シリーズ",
    groupBy: { kind: "prefix", prefix: "cv" },
    groupSort: "last-played",
    sort: sortOf("title-asc"),
  });

  it("「CVのソート」「作品のソート」の2欄を出し、グループ分けなしでは「既定のソート」1欄だけを出す", async () => {
    mockApi({
      "GET /api/tag-prefixes": [
        buildTagPrefix({ prefix: "cv", label: "CV", color: "cv", protected: true }),
      ],
    });
    const store = renderHost([...defaultSmartFolders(), grouped, folderA]);

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder: grouped }));
    expect(await screen.findByLabelText("CVのソート")).toHaveTextContent("最近再生した順");
    expect(screen.getByLabelText("作品のソート")).toHaveTextContent("タイトル（A→Z）");
    expect(screen.queryByLabelText("既定のソート")).toBeNull();

    act(() => store.set(smartFolderDialogAtom, null));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder: folderA }));
    expect(await screen.findByLabelText("既定のソート")).toBeInTheDocument();
    expect(screen.queryByLabelText("CVのソート")).toBeNull();
  });

  it("グループ分けを変えると値の並びはそのグループ分けの初期値になり、開いたときのグループ分けに戻すと保存済みの値に戻る", async () => {
    const api = mockApi({
      "GET /api/smart-folders": [...defaultSmartFolders(), grouped],
      "PATCH /api/smart-folders/:id": () => ({ ...grouped, groupBy: null, groupSort: null }),
      "GET /api/tag-prefixes": [
        buildTagPrefix({ prefix: "cv", label: "CV", color: "cv", protected: true }),
      ],
    });
    const store = renderHost([...defaultSmartFolders(), grouped]);
    const user = userEvent.setup();

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder: grouped }));
    await screen.findByLabelText("グループ分け");

    await choose(user, "グループ分け", "追加年");
    expect(screen.getByLabelText("追加年のソート")).toHaveTextContent("年（新しい順）");

    await choose(user, "グループ分け", "CV");
    expect(screen.getByLabelText("CVのソート")).toHaveTextContent("最近再生した順");

    await choose(user, "グループ分け", "なし");
    expect(screen.queryByLabelText("CVのソート")).toBeNull();
    expect(screen.getByLabelText("既定のソート")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
    expect(api.requestsTo("PATCH /api/smart-folders/:id")[0]?.body).toEqual({
      groupBy: null,
      groupSort: null,
    });
  });
});

describe("条件のフォーム", () => {
  it("全種類の行に欄の値を並べ、外した結果の検索条件だけを保存で送る", async () => {
    const folder = buildSmartFolder({
      id: "sf-00000000-0000-4000-8000-0000000000c1",
      name: "丙",
      query: {
        ...EMPTY_QUERY,
        bookmarked: true,
        keyword: [{ text: "雨", exclude: false }],
      },
    });
    const api = mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), folder],
      "PATCH /api/smart-folders/:id": ({ body }) => ({ ...folder, ...(body as object) }),
    });
    const store = renderHost([...defaultSmartFolders(), folder]);
    const user = userEvent.setup();

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder }));
    await screen.findByLabelText("名前");
    expect(screen.getByLabelText("キーワード")).toHaveValue("雨");
    expect(
      within(screen.getByRole("radiogroup", { name: "お気に入り" })).getByRole("radio", {
        name: "あり",
      }),
    ).toBeChecked();

    await user.click(screen.getByRole("button", { name: "キーワードを外す" }));
    expect(screen.getByLabelText("キーワード")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "キーワードを外す" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
    const sent = api.requestsTo("PATCH /api/smart-folders/:id")[0]?.body as {
      query: { keyword: unknown; bookmarked: unknown };
    };
    expect(sent.query.keyword).toBeNull();
    expect(sent.query.bookmarked).toBe(true);
  });

  it("「すべて」の編集では、条件の行が無効（＋タグ・キーワードの入力は disabled、外す × は出ない）", async () => {
    const all = defaultSmartFolders().find((folder) => folder.id === ALL_SMART_FOLDER_ID)!;
    mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": defaultSmartFolders(),
    });
    const store = renderHost();

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder: all }));
    await screen.findByLabelText("名前");

    expect(screen.getByRole("button", { name: "＋タグ" })).toBeDisabled();
    expect(screen.getByLabelText("キーワード")).toBeDisabled();
    expect(document.querySelectorAll(".mll-qf__clear")).toHaveLength(0);
  });

  it("キーワードの入力を Tab で通り過ぎて名前だけ変えて保存しても、query は送らない。名前の Enter でも保存できる", async () => {
    const folder = buildSmartFolder({
      id: "sf-00000000-0000-4000-8000-0000000000c4",
      name: "庚",
      // 保存済みの query のキーの順が正規形と違っても、直していなければ送らない
      query: Object.fromEntries(
        Object.entries({ ...EMPTY_QUERY, keyword: [{ text: "雨", exclude: false }] }).reverse(),
      ) as unknown as typeof EMPTY_QUERY,
    });
    const api = mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), folder],
      "PATCH /api/smart-folders/:id": ({ body }) => ({ ...folder, ...(body as object) }),
    });
    const store = renderHost([...defaultSmartFolders(), folder]);
    const user = userEvent.setup();

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder }));
    const name = await screen.findByLabelText("名前");
    await user.click(screen.getByLabelText("キーワード"));
    await user.tab();
    await user.clear(name);
    await user.type(name, "辛{Enter}");

    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
    expect(api.requestsTo("PATCH /api/smart-folders/:id")[0]?.body).toEqual({ name: "辛" });
  });

  it("キーワードの表記だけを直した（あめ → アメ）ときも、query を送って保存できる", async () => {
    const folder = buildSmartFolder({
      id: "sf-00000000-0000-4000-8000-0000000000c5",
      name: "壬",
      query: { ...EMPTY_QUERY, keyword: [{ text: "あめ", exclude: false }] },
    });
    const api = mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), folder],
      "PATCH /api/smart-folders/:id": ({ body }) => ({ ...folder, ...(body as object) }),
    });
    const store = renderHost([...defaultSmartFolders(), folder]);
    const user = userEvent.setup();

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder }));
    await screen.findByLabelText("名前");
    const keyword = screen.getByLabelText("キーワード");
    await user.clear(keyword);
    await user.type(keyword, "アメ");
    await user.tab();
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
    expect(api.requestsTo("PATCH /api/smart-folders/:id")[0]?.body).toMatchObject({
      query: { keyword: [{ text: "アメ", exclude: false }] },
    });
  });

  it("条件の行の下書きが通らない間は、保存を押せない（保存の操作で送らない）", async () => {
    const folder = buildSmartFolder({
      id: "sf-00000000-0000-4000-8000-0000000000c2",
      name: "丁",
      query: { ...EMPTY_QUERY, bookmarked: true },
    });
    const api = mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), folder],
      "PATCH /api/smart-folders/:id": ({ body }) => ({ ...folder, ...(body as object) }),
    });
    const store = renderHost([...defaultSmartFolders(), folder]);
    const user = userEvent.setup();

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder }));
    await screen.findByLabelText("名前");
    await user.type(screen.getByRole("textbox", { name: "下限" }), "60");
    await user.type(screen.getByRole("textbox", { name: "上限" }), "30");

    expect(screen.getByRole("button", { name: "保存" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(api.requestsTo("PATCH /api/smart-folders/:id")).toHaveLength(0);
  });

  it("条件式を持つビューは、読み取りの行で見せ、名前を直して保存しても条件式が保たれる", async () => {
    const extra = {
      type: "or" as const,
      children: [{ type: "tag" as const, tag: "雨" }, { type: "hasError" as const }],
    };
    const folder = buildSmartFolder({
      id: "sf-00000000-0000-4000-8000-0000000000c3",
      name: "戊",
      query: queryOfCondition({ type: "and", children: [extra] }),
    });
    const api = mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), folder],
      "PATCH /api/smart-folders/:id": ({ body }) => ({ ...folder, ...(body as object) }),
    });
    const store = renderHost([...defaultSmartFolders(), folder]);
    const user = userEvent.setup();

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder }));
    const name = await screen.findByLabelText("名前");
    expect(screen.getByText("そのほか")).toBeInTheDocument();
    await user.clear(name);
    await user.type(name, "己");
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
    // 条件を直していないので、条件（条件式）は送らず、保存済みのまま残る
    const sent = api.requestsTo("PATCH /api/smart-folders/:id")[0]?.body as { name: string };
    expect(sent).toEqual({ name: "己" });
  });
});

describe("ソートの欄", () => {
  it("どのビューにも既定を設定できる。選んでいるときだけ「このソートで固定する」を出し、保存した値が開き直すと効いている", async () => {
    const api = mockApi({
      "GET /api/tag-prefixes": [],
      "GET /api/smart-folders": [...defaultSmartFolders(), folderA],
      "PATCH /api/smart-folders/:id": ({ body }) => ({ ...folderA, ...(body as object) }),
    });
    const store = renderHost();
    const user = userEvent.setup();

    act(() => store.set(smartFolderDialogAtom, { kind: "edit", folder: folderA }));
    expect(await screen.findByRole("combobox", { name: "既定のソート" })).toHaveTextContent(
      "既定なし（引き継ぐ）",
    );
    expect(screen.queryByRole("checkbox", { name: "このソートで固定する" })).toBeNull();

    await choose(user, "既定のソート", /^タイトル（A→Z）/);
    await user.click(screen.getByRole("checkbox", { name: "このソートで固定する" }));
    await user.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(store.get(smartFolderDialogAtom)).toBeNull());
    expect(api.requestsTo("PATCH /api/smart-folders/:id")[0]?.body).toEqual({
      sort: { id: "title-asc", fixed: true },
    });
  });

  it("固定したビューを開くと、そのソートと固定が効いていて、既定なしに戻すと固定の欄が消える", async () => {
    mockApi({ "GET /api/tag-prefixes": [] });
    const store = renderHost();
    const user = userEvent.setup();

    act(() =>
      store.set(smartFolderDialogAtom, {
        kind: "edit",
        folder: { ...folderA, sort: { id: "title-asc", fixed: true } },
      }),
    );
    expect(await screen.findByRole("combobox", { name: "既定のソート" })).toHaveTextContent(
      "タイトル（A→Z）",
    );
    expect(screen.getByRole("checkbox", { name: "このソートで固定する" })).toBeChecked();

    await choose(user, "既定のソート", /^既定なし/);
    expect(screen.queryByRole("checkbox", { name: "このソートで固定する" })).toBeNull();
  });

  it("「すべて」にも既定と固定を設定できる", async () => {
    mockApi({ "GET /api/tag-prefixes": [] });
    const store = renderHost();

    act(() =>
      store.set(smartFolderDialogAtom, {
        kind: "edit",
        folder: defaultSmartFolders().find((folder) => folder.id === "all")!,
      }),
    );
    expect(await screen.findByRole("combobox", { name: "既定のソート" })).toBeEnabled();
  });
});

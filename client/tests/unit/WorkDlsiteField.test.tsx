import { createElement, type ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider, createStore } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyDlsiteState, type Work } from "@mimimilli/shared";
import { SCAN_CANDIDATES_QUERY_KEY } from "../../src/entities/scan/scanCandidatesCache";
import { WorkDlsiteField } from "../../src/features/library/ui/preview/WorkDlsiteField";
import { useWorkPageEditor } from "../../src/features/library/ui/preview/useWorkPageEditor";
import GlobalToast from "../../src/app/ui/GlobalToast";
import { apiError, mockApi, type ApiRequest } from "../helpers/api";
import {
  buildDlsitePreview,
  buildScanCandidate,
  buildSettings,
  buildWork,
  buildWorkEditSnapshotOf,
  buildDlsiteApplyResponse,
  buildWorkSourceMutationResult,
} from "../helpers/builders";

const fetchDlsiteInfo = vi.fn();
const applyDlsiteInfo = vi.fn<(request: ApiRequest) => unknown>();
const patchWork = vi.fn<(request: ApiRequest) => unknown>();
let api: ReturnType<typeof mockApi>;
let sourceWork: Work;
let sourceRevision: string;
const updateDlsiteState = vi.fn<(request: ApiRequest) => unknown>();

function makeWork(overrides: Parameters<typeof buildWork>[0] = {}): Work {
  return buildWork({
    title: "現在タイトル",
    tags: ["サークル/夜想曲"],
    dlsite: { ...emptyDlsiteState(), rjCode: "RJ501001" },
    ...overrides,
  });
}

const makeSnapshot = buildWorkEditSnapshotOf;
const DIALOG_TITLE = "DLsite情報の適用";

function renderField(work: Work) {
  sourceWork = work;
  sourceRevision = "rev-1";
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const store = createStore();
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(JotaiProvider, { store }, children),
    );
  const view = render(
    <>
      <Field work={work} />
      <GlobalToast />
    </>,
    { wrapper },
  );
  return {
    queryClient,
    rerender(next: Work) {
      view.rerender(
        <>
          <Field work={next} />
          <GlobalToast />
        </>,
      );
    },
  };
}

function Field({ work }: { work: Work }) {
  return <WorkDlsiteField work={work} editor={useWorkPageEditor(work)} />;
}

/** 行を押してポップオーバーを開き、正本の読み込みが済んで操作できるまで待つ */
async function openPopover() {
  fireEvent.click(screen.getByRole("button", { name: "DLsite連携を開く" }));
  const confirm = await screen.findByRole("button", { name: "取得結果を確認" });
  await waitFor(() => expect(screen.getByLabelText("この作品は連携しない")).toBeEnabled());
  return confirm;
}

async function openDialog() {
  fireEvent.click(await openPopover());
  await waitFor(() => expect(screen.getByText(DIALOG_TITLE)).toBeInTheDocument());
}

async function applySelected() {
  await openDialog();
  fireEvent.click(screen.getByRole("button", { name: "選択内容を適用" }));
}

describe("WorkDlsiteField", () => {
  beforeEach(() => {
    fetchDlsiteInfo.mockReset();
    applyDlsiteInfo.mockReset();
    updateDlsiteState.mockReset();
    patchWork.mockReset();
    api = mockApi({
      "GET /api/works/:id/source": () => makeSnapshot(sourceWork, sourceRevision),
      "POST /api/dlsite/:id/fetch": () => fetchDlsiteInfo() as unknown,
      "POST /api/dlsite/:id/apply": (request) => applyDlsiteInfo(request),
      "PATCH /api/dlsite/:id": (request) => updateDlsiteState(request),
      "PATCH /api/works/:id": (request) => patchWork(request),
      "GET /api/tag-prefixes": [],
      "GET /api/tags": [],
      "GET /api/settings": buildSettings(),
      "GET /api/scan/candidates": { scanCompleted: true, candidates: [] },
    });
  });

  it("情報欄の行は連携状態を値で見せ、押すまでポップオーバーは開かない", () => {
    renderField(makeWork());
    expect(screen.getByText("RJ501001")).toBeInTheDocument();
    expect(screen.queryByLabelText("DLsite RJ/VJコード")).not.toBeInTheDocument();
  });

  it("ポップオーバーは状態ピルとコード入力を出し、未連携の作品には「未連携」を出す", async () => {
    renderField(makeWork({ dlsite: emptyDlsiteState(), physicalPath: "/lib/作品", title: "作品" }));
    await openPopover();
    const popover = screen.getByRole("dialog", { name: "DLsite連携" });
    expect(within(popover).getByText("未連携")).toBeInTheDocument();
    expect(within(popover).getByPlaceholderText("RJ123456 / VJ123456")).toBeInTheDocument();
  });

  it("入力欄で Enter を押すと取得結果を確認し、ポップオーバーを閉じて差分ダイアログを開く", async () => {
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview());
    renderField(makeWork());
    await openPopover();

    fireEvent.keyDown(screen.getByLabelText("DLsite RJ/VJコード"), { key: "Enter" });

    await waitFor(() => expect(screen.getByText(DIALOG_TITLE)).toBeInTheDocument());
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "DLsite連携" })).not.toBeInTheDocument(),
    );
  });

  it("成功: 適用でダイアログが閉じ、エラーを出さず「元に戻す」付きの成功トーストを出す", async () => {
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview());
    applyDlsiteInfo.mockReturnValue(
      buildDlsiteApplyResponse(makeSnapshot(makeWork({ title: "取得タイトル" }), "rev-2")),
    );

    renderField(makeWork());
    await applySelected();

    await waitFor(() => expect(applyDlsiteInfo).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText(DIALOG_TITLE)).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("DLsite情報を適用しました")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "元に戻す" })).toBeInTheDocument();
  });

  it("「元に戻す」は適用後の版を基準に、適用前のタイトル・タグ・URLを書き戻す", async () => {
    const work = makeWork({ tags: ["サークル/夜想曲", "cv/既存"] });
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview({ cvs: ["新CV"] }));
    applyDlsiteInfo.mockReturnValue(
      buildDlsiteApplyResponse(
        makeSnapshot(
          makeWork({
            title: "取得タイトル",
            tags: ["サークル/夜想曲", "cv/既存", "cv/新CV"],
            urls: [
              {
                label: "DLsite",
                url: "https://www.dlsite.com/maniax/work/=/product_id/RJ501001.html",
              },
            ],
          }),
          "rev-2",
        ),
      ),
    );
    patchWork.mockReturnValue(buildWorkSourceMutationResult(makeSnapshot(work, "rev-3")));

    renderField(work);
    await applySelected();
    fireEvent.click(await screen.findByRole("button", { name: "元に戻す" }));

    await waitFor(() => expect(patchWork).toHaveBeenCalledTimes(1));
    expect(patchWork.mock.calls[0]![0].body).toEqual({
      sourceRevision: "rev-2",
      title: "現在タイトル",
      tags: ["サークル/夜想曲", "cv/既存"],
      urls: [],
    });
  });

  it("適用のあとに他で変わっていて「元に戻す」が 409 なら、専用の文言を出し、元に戻すは出し直さない", async () => {
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview());
    applyDlsiteInfo.mockReturnValue(
      buildDlsiteApplyResponse(makeSnapshot(makeWork({ title: "取得タイトル" }), "rev-2")),
    );
    patchWork.mockReturnValue(apiError(409, "source_changed", "changed"));

    renderField(makeWork());
    await applySelected();
    fireEvent.click(await screen.findByRole("button", { name: "元に戻す" }));

    expect(
      await screen.findByText(
        "DLsite情報の適用のあとに作品データが変わったため元に戻せませんでした。",
      ),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "元に戻す" })).not.toBeInTheDocument(),
    );
  });

  it("カバーだけを適用したときは、戻せるものが無いので「元に戻す」を出さない", async () => {
    const work = makeWork({
      tags: ["サークル/夜想曲"],
      urls: [
        { label: "DLsite", url: "https://www.dlsite.com/maniax/work/=/product_id/RJ501001.html" },
      ],
    });
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview({ title: work.title }));
    applyDlsiteInfo.mockReturnValue(buildDlsiteApplyResponse(makeSnapshot(work, "rev-2")));
    api = mockApi({
      "GET /api/works/:id/source": () => makeSnapshot(work),
      "POST /api/dlsite/:id/fetch": () => fetchDlsiteInfo() as unknown,
      "POST /api/dlsite/:id/apply": (request) => applyDlsiteInfo(request),
      "GET /api/tag-prefixes": [],
      "GET /api/tags": [],
      "GET /api/settings": buildSettings(),
      "GET /api/scan/candidates": { scanCompleted: true, candidates: [] },
    });

    renderField(work);
    await applySelected();

    await waitFor(() => expect(screen.getByText("DLsite情報を適用しました")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "元に戻す" })).not.toBeInTheDocument();
  });

  it("カバーを適用できなかったときは、成功の代わりにカバーの一文を添えた警告トーストを出す", async () => {
    const work = makeWork();
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview());
    applyDlsiteInfo.mockReturnValue(buildDlsiteApplyResponse(makeSnapshot(work), "not_cached"));

    renderField(work);
    await applySelected();

    await waitFor(() =>
      expect(
        screen.getByText(
          "DLsite情報を適用しました。カバー画像を取得できていないため、カバーは適用できませんでした",
        ),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText("DLsite情報を適用しました")).not.toBeInTheDocument();
  });

  it("節の件数と初期選択と「N 件を選択」を出し、送る内容は版と選択だけになる", async () => {
    const work = makeWork({ tags: ["サークル/旧サークル", "cv/既存"] });
    fetchDlsiteInfo.mockReturnValue(
      buildDlsitePreview({ title: "取得タイトル", circle: "夜想曲", cvs: ["既存", "新CV"] }),
    );
    applyDlsiteInfo.mockReturnValue(buildDlsiteApplyResponse(makeSnapshot(work)));

    renderField(work);
    await openDialog();

    const dialog = screen.getByRole("dialog", { name: /DLsite情報の適用/ });
    expect(within(dialog).getByRole("heading", { name: /^変更\s*3$/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { name: /^追加するタグ\s*2$/ })).toBeInTheDocument();
    expect(within(dialog).queryByRole("heading", { name: /^変更なし/ })).not.toBeInTheDocument();
    expect(within(dialog).getByText("RJ501001")).toBeInTheDocument();
    expect(screen.getByLabelText("サークル/夜想曲")).not.toBeChecked();
    expect(screen.getByLabelText("cv/新CV")).toBeChecked();
    const tagGroup = screen.getByRole("group", { name: "追加するタグ" });
    expect(within(tagGroup).getAllByRole("checkbox")).toHaveLength(2);
    expect(within(dialog).getByText("置き換え")).toBeInTheDocument();
    expect(within(dialog).getByText("3 件を選択")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "選択内容を適用" }));

    await waitFor(() => expect(applyDlsiteInfo).toHaveBeenCalledTimes(1));
    expect(applyDlsiteInfo.mock.calls[0]![0].body).toEqual({
      sourceRevision: "rev-1",
      infoRevision: "1700000000000:1",
      apply: { title: false, cover: true, url: true, tags: ["cv/新CV"] },
    });
  });

  it("0件選択のときは適用を押しても送らない", async () => {
    const work = makeWork({
      urls: [
        {
          label: "DLsite",
          url: "https://www.dlsite.com/maniax/work/=/product_id/RJ501001.html",
        },
      ],
    });
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview({ coverUrl: null }));

    renderField(work);
    await openDialog();
    expect(screen.getByText("0 件を選択")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "選択内容を適用" }));

    expect(applyDlsiteInfo).not.toHaveBeenCalled();
  });

  it.each(["source_changed", "dlsite_refetch_required"])(
    "適用が %s で失敗したらダイアログを閉じずにメッセージを出し、適用の代わりに「取得し直す」を出す",
    async (code) => {
      fetchDlsiteInfo.mockReturnValue(buildDlsitePreview());
      applyDlsiteInfo.mockReturnValue(apiError(409, code));

      renderField(makeWork());
      await applySelected();

      const dialog = screen.getByRole("dialog", { name: /DLsite情報の適用/ });
      await waitFor(() => expect(within(dialog).getByRole("alert")).toBeInTheDocument());
      expect(within(dialog).queryByRole("button", { name: "選択内容を適用" })).toBeNull();

      fireEvent.click(within(dialog).getByRole("button", { name: "取得し直す" }));
      await waitFor(() => expect(fetchDlsiteInfo).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(within(dialog).queryByRole("alert")).toBeNull());
      expect(within(dialog).getByRole("button", { name: "選択内容を適用" })).toBeInTheDocument();
    },
  );

  it("取得で正本の版が進んでいたら読み直し、差分・適用・元に戻すをその版から作る", async () => {
    const work = makeWork();
    const advanced = makeWork({ title: "取得で変わったタイトル" });
    fetchDlsiteInfo.mockImplementation(() => {
      sourceWork = advanced;
      sourceRevision = "rev-2";
      return buildDlsitePreview({}, "rev-2");
    });
    applyDlsiteInfo.mockReturnValue(
      buildDlsiteApplyResponse(makeSnapshot(makeWork({ title: "取得タイトル" }), "rev-3")),
    );

    renderField(work);
    await openDialog();
    const dialog = screen.getByRole("dialog", { name: /DLsite情報の適用/ });
    expect(within(dialog).getByText("取得で変わったタイトル")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "選択内容を適用" }));
    await waitFor(() => expect(applyDlsiteInfo).toHaveBeenCalledTimes(1));
    expect(applyDlsiteInfo.mock.calls[0]![0].body).toMatchObject({ sourceRevision: "rev-2" });
    fireEvent.click(await screen.findByRole("button", { name: "元に戻す" }));
    await waitFor(() => expect(patchWork).toHaveBeenCalledTimes(1));
    expect(patchWork.mock.calls[0]![0].body).toMatchObject({
      sourceRevision: "rev-3",
      title: "取得で変わったタイトル",
    });
  });

  it("正本を読めないときはポップオーバーに理由を出し、操作を止める", async () => {
    api = mockApi({
      "GET /api/works/:id/source": () => apiError(409, "conflict", "同じ ID の作品があります"),
      "GET /api/tag-prefixes": [],
      "GET /api/tags": [],
      "GET /api/settings": buildSettings(),
    });
    renderField(makeWork());
    fireEvent.click(screen.getByRole("button", { name: "DLsite連携を開く" }));
    const popover = await screen.findByRole("dialog", { name: "DLsite連携" });
    expect(await within(popover).findByRole("alert")).toHaveTextContent("同じ ID の作品があります");
    expect(within(popover).getByRole("button", { name: "取得結果を確認" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(within(popover).getByLabelText("この作品は連携しない")).toBeDisabled();
  });

  it("RJコードを空にして保存すると空文字を送り、入力欄は空のまま", async () => {
    const work = makeWork();
    updateDlsiteState.mockReturnValue(
      buildWorkSourceMutationResult(
        makeSnapshot({ ...work, dlsite: { ...emptyDlsiteState(), rjCode: "" } }),
      ),
    );

    renderField(work);
    await openPopover();
    const input = screen.getByLabelText("DLsite RJ/VJコード");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "コードを保存" }));

    await waitFor(() => expect(updateDlsiteState).toHaveBeenCalledTimes(1));
    expect(updateDlsiteState.mock.calls[0]![0].body).toEqual({
      sourceRevision: "rev-1",
      rjCode: "",
    });
    expect(input).toHaveValue("");
  });

  it("「この作品は連携しない」を押すと連携しない設定を送る", async () => {
    const work = makeWork();
    updateDlsiteState.mockReturnValue(
      buildWorkSourceMutationResult(
        makeSnapshot({ ...work, dlsite: { ...work.dlsite, status: "skipped" } }),
      ),
    );

    renderField(work);
    await openPopover();
    fireEvent.click(screen.getByLabelText("この作品は連携しない"));

    await waitFor(() => expect(updateDlsiteState).toHaveBeenCalledTimes(1));
    expect(updateDlsiteState.mock.calls[0]![0].body).toEqual({
      sourceRevision: "rev-1",
      skipped: true,
    });
  });

  it("失敗: 適用が例外を投げても生のエラーメッセージを画面に出さず、ダイアログのエラー欄に出す", async () => {
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview());
    applyDlsiteInfo.mockReturnValue(
      new Response("invalidate.run is not a function", { status: 500 }),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    renderField(makeWork());
    await applySelected();

    await waitFor(() =>
      expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent(
        "DLsite情報を適用できませんでした",
      ),
    );
    expect(screen.queryByText(/is not a function/)).not.toBeInTheDocument();
  });

  it("失敗: 適用が失敗してキャンセルし、同じ作品で開き直しても前のエラーは残らない", async () => {
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview());
    applyDlsiteInfo.mockReturnValue(new Response("boom", { status: 500 }));
    vi.spyOn(console, "error").mockImplementation(() => {});

    renderField(makeWork());
    await applySelected();
    await waitFor(() =>
      expect(within(screen.getByRole("dialog")).getByRole("alert")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(screen.queryByText(DIALOG_TITLE)).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await openDialog();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("適用中は適用・キャンセルが disabled 属性でなく aria-disabled になり、押し直しても適用は1回だけ", async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview());
    applyDlsiteInfo.mockImplementation(async () => {
      await held;
      return new Response("boom", { status: 500 });
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    renderField(makeWork());
    await openDialog();
    const apply = screen.getByRole("button", { name: "選択内容を適用" });
    fireEvent.click(apply);

    await waitFor(() => expect(apply).toHaveAttribute("aria-disabled", "true"));
    expect(apply).not.toHaveAttribute("disabled");
    expect(screen.getByRole("button", { name: "キャンセル" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    fireEvent.click(apply);
    release();

    await waitFor(() =>
      expect(within(screen.getByRole("dialog")).getByRole("alert")).toBeInTheDocument(),
    );
    expect(applyDlsiteInfo).toHaveBeenCalledTimes(1);
  });

  it("画像なし: カバーは「変更なし」の対象外として、理由を文字で出す", async () => {
    const work = makeWork();
    fetchDlsiteInfo.mockReturnValue(
      buildDlsitePreview({ title: work.title, cvs: ["新CV"], coverUrl: null }),
    );

    renderField(work);
    await openDialog();

    const dialog = screen.getByRole("dialog", { name: /DLsite情報の適用/ });
    expect(within(dialog).getByRole("heading", { name: /^変更なし\s*2$/ })).toBeInTheDocument();
    expect(within(dialog).getByText("DLsiteに画像がありません")).toBeInTheDocument();
    expect(within(dialog).getByText("対象外")).toBeInTheDocument();
    expect(within(dialog).getByText("同一")).toBeInTheDocument();
  });

  it("カバーがキャッシュに無いとき、カバーは理由つきで対象外になる", async () => {
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview({}, "rev-1", { cachedCover: null }));

    renderField(makeWork());
    await openDialog();

    expect(screen.getByText("画像を取得できていません")).toBeInTheDocument();
  });

  it("適用済みのタグは折りたたみで件数を出す", async () => {
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview({ circle: "夜想曲" }));

    renderField(makeWork());
    await openDialog();

    expect(screen.getByText("適用済みのタグ（1）")).toBeInTheDocument();
  });

  it.each([
    { name: "同じRJコードの候補がキャッシュにあるとき", rjCode: "RJ501001", refetched: 1 },
    { name: "同じRJコードの候補がキャッシュに無いとき", rjCode: "RJ999999", refetched: 0 },
  ])("取得後の候補一覧の取り直し: $name", async ({ rjCode, refetched }) => {
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview());
    const { queryClient } = renderField(makeWork());
    queryClient.setQueryData(SCAN_CANDIDATES_QUERY_KEY, {
      scanCompleted: true,
      candidates: [buildScanCandidate({ path: "候補", rjCode })],
    });

    await openDialog();

    expect(api.requestsTo("GET /api/scan/candidates")).toHaveLength(refetched);
  });

  it("差分0件: 確認ダイアログを開かず結果をトーストで通知する", async () => {
    const work = makeWork({
      title: "同一タイトル",
      urls: [
        {
          label: "DLsite",
          url: "https://www.dlsite.com/maniax/work/=/product_id/RJ501001.html",
        },
      ],
    });
    fetchDlsiteInfo.mockReturnValue(buildDlsitePreview({ title: "同一タイトル", coverUrl: null }));
    api = mockApi({
      "GET /api/works/:id/source": () => makeSnapshot(work),
      "POST /api/dlsite/:id/fetch": () => fetchDlsiteInfo() as unknown,
      "GET /api/tag-prefixes": [],
      "GET /api/tags": [],
      "GET /api/settings": buildSettings(),
      "GET /api/scan/candidates": { scanCompleted: true, candidates: [] },
    });

    renderField(work);
    fireEvent.click(await openPopover());

    await waitFor(() =>
      expect(screen.getByText("DLsiteの情報は現在の内容と同じでした")).toBeInTheDocument(),
    );
    expect(screen.queryByText(DIALOG_TITLE)).not.toBeInTheDocument();
  });

  describe.each([
    {
      name: "作品にカバーが無くDLsiteのカバーを取得できない: 警告で理由を伝える",
      workOverrides: {},
      cachedCover: null,
      coverUrl: "https://example.test/cover.jpg",
      type: "warning",
      message:
        "DLsiteの情報は現在の内容と同じでした。カバー画像を取得できなかったため、カバーは付けられませんでした",
    },
    {
      name: "作品にカバーがある: 従来の通知",
      workOverrides: { coverKind: "unmeasured", coverImage: "cover.jpg" } as const,
      cachedCover: null,
      coverUrl: "https://example.test/cover.jpg",
      type: "info",
      message: "DLsiteの情報は現在の内容と同じでした",
    },
    {
      name: "DLsiteにカバーが無い: 従来の通知",
      workOverrides: {},
      cachedCover: null,
      coverUrl: null,
      type: "info",
      message: "DLsiteの情報は現在の内容と同じでした",
    },
  ])(
    "差分0件でカバーが付かないとき",
    ({ name, workOverrides, cachedCover, coverUrl, message, type }) => {
      it(name, async () => {
        const work = makeWork({
          title: "同一タイトル",
          urls: [
            {
              label: "DLsite",
              url: "https://www.dlsite.com/maniax/work/=/product_id/RJ501001.html",
            },
          ],
          ...workOverrides,
        });
        fetchDlsiteInfo.mockReturnValue(
          buildDlsitePreview({ title: "同一タイトル", coverUrl }, "rev-1", { cachedCover }),
        );
        api = mockApi({
          "GET /api/works/:id/source": () => makeSnapshot(work),
          "POST /api/dlsite/:id/fetch": () => fetchDlsiteInfo() as unknown,
          "GET /api/tag-prefixes": [],
          "GET /api/tags": [],
          "GET /api/settings": buildSettings(),
          "GET /api/scan/candidates": { scanCompleted: true, candidates: [] },
        });

        renderField(work);
        fireEvent.click(await openPopover());

        const text = await screen.findByText(message);
        expect(screen.queryByText(DIALOG_TITLE)).not.toBeInTheDocument();
        expect(text.closest("[data-type]")).toHaveAttribute("data-type", type);
      });
    },
  );

  it("取得に失敗したらポップオーバーを開いたまま、エラーを出す", async () => {
    fetchDlsiteInfo.mockReturnValue(apiError(404, "not_found"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    renderField(makeWork());
    fireEvent.click(await openPopover());

    const popover = await screen.findByRole("dialog", { name: "DLsite連携" });
    await waitFor(() => expect(within(popover).getByRole("alert")).toBeInTheDocument());
  });

  it("rjCodeがnullのときフォルダー名から検出した値を初期表示する", async () => {
    renderField(
      makeWork({
        physicalPath: "/lib/RJ900001_作品",
        title: "作品",
        dlsite: emptyDlsiteState(),
      }),
    );
    await openPopover();
    expect(screen.getByLabelText("DLsite RJ/VJコード")).toHaveValue("RJ900001");
  });

  it("コードの初期値は、一覧への反映を待つ作品ではなく正本から作る", async () => {
    const work = makeWork();
    const { queryClient } = renderField(work);
    const sourceKey = WORK_QUERY_KEYS.source(work.id);
    await waitFor(() => expect(queryClient.getQueryData(sourceKey)).toBeDefined());
    sourceWork = makeWork({ dlsite: { ...emptyDlsiteState(), rjCode: "RJ777777" } });
    await act(() => queryClient.refetchQueries({ queryKey: sourceKey }));
    await openPopover();
    expect(screen.getByLabelText("DLsite RJ/VJコード")).toHaveValue("RJ777777");
  });

  it("明示の空RJコードではフォルダー名から検出しない", async () => {
    renderField(
      makeWork({
        physicalPath: "/lib/RJ900001_作品",
        dlsite: { ...emptyDlsiteState(), rjCode: "" },
      }),
    );
    await openPopover();
    expect(screen.getByLabelText("DLsite RJ/VJコード")).toHaveValue("");
  });

  it("タイトル保存でwork参照が変わっても入力中のRJコードは残る", async () => {
    const work = makeWork({
      physicalPath: "/lib/RJ900001_作品",
      title: "作品",
      dlsite: emptyDlsiteState(),
    });
    const { rerender } = renderField(work);
    await openPopover();
    const input = screen.getByLabelText("DLsite RJ/VJコード");
    expect(input).toHaveValue("RJ900001");
    fireEvent.change(input, { target: { value: "RJ111111" } });
    rerender({ ...work, title: "保存したタイトル" });
    expect(screen.getByLabelText("DLsite RJ/VJコード")).toHaveValue("RJ111111");
  });
});

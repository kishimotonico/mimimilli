// ScanModal のEsc/backdrop挙動のコンポーネントテスト。
import { createElement, Fragment } from "react";
import { PresenceWrapper, pressBackdrop, pressEscape } from "./dialogTestUtils";
import { cleanup, render, screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider as JotaiProvider, createStore } from "jotai";
import { QueryClient, QueryClientProvider, type InfiniteData } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  type ScanCandidate,
  type ScanJobSnapshot,
  type ScanDiagnostics,
  type ScanRecord,
  type Work,
  type WorkEditSnapshot,
  type WorkListItem,
  type WorksPage,
  workspacePath,
} from "@mimimilli/shared";
import * as workApi from "../../src/entities/work/api";
import ScanModal from "../../src/features/scan/ui/ScanModal";
import GlobalToast from "../../src/app/ui/GlobalToast";
import { SMART_FOLDER_QUERY_KEYS } from "../../src/entities/smart-folder/queryKeys";
import { WORK_QUERY_KEYS } from "../../src/entities/work/queryKeys";
import { refreshScanCandidates } from "../../src/entities/scan/scanCandidatesCache";
import { scanResultsRefreshedAtom } from "../../src/entities/scan/model/atoms";
import { scanJobStoreAtom } from "../../src/entities/scan/model/scanJobStore";
import {
  flushUnregisteredListSize,
  mockUnregisteredListSize,
} from "../helpers/unregisteredListSize";
import { createFakeScanJobStore } from "../helpers/fakeJobStores";
import { SCAN_QUERY_KEYS } from "../../src/features/scan/api";
import { apiError, apiNoContent, mockApi, type ApiMock, type ApiRequest } from "../helpers/api";
import {
  buildScanCandidate,
  buildScanCandidatesRegisterResponse,
  buildScanDiagnostics,
  buildScanRecord,
  buildSettings,
  buildWork,
  buildWorkEditSnapshotOf,
  buildWorkListItem,
  buildWorkSourceMutationResult,
  buildWorksPage,
} from "../helpers/builders";

/** GET /works?scanRecord=new が返す、サーバーの記録上の新規作品。テストごとに登録した作品だけ返す */
const worksById = new Map<string, WorkListItem>();
let api: ApiMock;
let worksByIdFails = false;
let patchWorkSourceReply: (request: ApiRequest) => unknown;
let registerReply: unknown;
let registerGate: Promise<void> | null = null;
let serverCandidates: ScanCandidate[] = [];
let appearedDuringRegister: ScanCandidate[] = [];
let vanishedDuringRegister: string[] = [];
let excludedCandidates: ScanCandidate[] = [];
const updatedFixture: ScanRecord["updatedWorks"] = [
  {
    workId: "u1",
    changes: [
      { kind: "moved", from: workspacePath("旧/u1"), to: workspacePath("u1") },
      { kind: "files", audioDelta: 3 },
    ],
  },
  { workId: "u2", changes: [{ kind: "meta" }, { kind: "files", audioDelta: 0 }] },
];

function toListItem(id: string, title: string, trackCount: number): WorkListItem {
  return buildWorkListItem({ id, title, trackCount });
}

function scanRecordQueries() {
  return api
    .requestsTo("GET /api/smart-folders/:id/works")
    .filter((request) => request.url.searchParams.get("scanRecord") === "new");
}

/** 契約形式（{error:{code,message}}）ではない500。利用者向け文言を持たない失敗として扱われる */
function unstructuredServerError(): Response {
  return new Response("Internal Server Error", { status: 500 });
}

function saveTitleReply(request: ApiRequest) {
  const { title } = request.body as { title: string };
  const item = worksById.get(newWork.id);
  if (item) worksById.set(newWork.id, { ...item, title });
  return buildWorkSourceMutationResult(scanSnapshot(title));
}

let restoreListSize: () => void = () => {};
afterEach(() => restoreListSize());

async function waitForListed(text: string) {
  await waitFor(() => {
    flushUnregisteredListSize();
    expect(screen.getByText(text)).toBeInTheDocument();
  });
}

async function showUnregisteredList() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushUnregisteredListSize();
  });
}

beforeEach(() => {
  restoreListSize = mockUnregisteredListSize();

  worksById.clear();
  worksById.set(newWork.id, toListItem(newWork.id, newWork.title, newWork.trackCount));
  worksByIdFails = false;
  patchWorkSourceReply = saveTitleReply;
  registerReply = buildScanCandidatesRegisterResponse();
  serverCandidates = [];
  appearedDuringRegister = [];
  vanishedDuringRegister = [];
  excludedCandidates = [];
  api = mockApi({
    "GET /api/smart-folders/:id/works": ({ url }: ApiRequest) => {
      if (url.searchParams.get("scanRecord") === "updated") {
        const kind = url.searchParams.get("scanChange");
        const items = updatedFixture
          .filter((entry) => !kind || entry.changes.some((change) => change.kind === kind))
          .map((entry) => toListItem(entry.workId, `更新${entry.workId}`, 1));
        return buildWorksPage(items, { total: items.length });
      }
      if (url.searchParams.get("scanRecord") !== "new") {
        return buildWorksPage([], { total: 0 });
      }
      if (worksByIdFails) return unstructuredServerError();
      const page = Number(url.searchParams.get("page") ?? 1);
      const limit = Number(url.searchParams.get("limit") ?? 200);
      const all = [...worksById.values()];
      return buildWorksPage(all.slice((page - 1) * limit, page * limit), { total: all.length });
    },
    "GET /api/works/:id": ({ params }: ApiRequest) =>
      params.id === work.id ? work : apiError(404, "not_found", `work not found: ${params.id}`),
    "GET /api/works/:id/source": () => scanSnapshot(work.title),
    "PATCH /api/works/:id": (request: ApiRequest) => patchWorkSourceReply(request),
    "POST /api/scan/candidates/register": async () => {
      await registerGate;
      const registered = new Set(
        (registerReply as { registered: { path: string }[] }).registered.map((entry) => entry.path),
      );
      serverCandidates = [
        ...serverCandidates.filter(
          (entry) => !registered.has(entry.path) && !vanishedDuringRegister.includes(entry.path),
        ),
        ...appearedDuringRegister,
      ];
      return registerReply;
    },
    "POST /api/scan/candidates/rj-code": ({ body }: ApiRequest) => {
      const { path, rjCode } = body as { path: string; rjCode: string };
      const base = serverCandidates.find((candidate) => candidate.path === path);
      const candidate = { ...base, rjCode: rjCode === "" ? null : rjCode };
      serverCandidates = serverCandidates.map((entry) =>
        entry.path === path ? (candidate as ScanCandidate) : entry,
      );
      return { candidate };
    },
    "POST /api/scan/candidates/exclude": ({ body }: ApiRequest) => {
      const { paths } = body as { paths: string[] };
      excludedCandidates.push(...serverCandidates.filter((entry) => paths.includes(entry.path)));
      serverCandidates = serverCandidates.filter((entry) => !paths.includes(entry.path));
      return apiNoContent();
    },
    "POST /api/scan/candidates/exclusions/restore": ({ body }: ApiRequest) => {
      const { paths } = body as { paths: string[] };
      serverCandidates = [
        ...serverCandidates,
        ...excludedCandidates.filter((entry) => paths.includes(entry.path)),
      ];
      excludedCandidates = excludedCandidates.filter((entry) => !paths.includes(entry.path));
      return apiNoContent();
    },
    "GET /api/scan/candidates": () => ({ scanCompleted: true, candidates: serverCandidates }),
    "GET /api/scan/candidates/exclusions": { exclusions: [] },
    "GET /api/scan/last": () => apiNoContent(),
    "GET /api/scan/diagnostics": buildScanDiagnostics(),
    "GET /api/settings": buildSettings(),
  });
});

const newWork = { id: "work-1", title: "追加された作品", trackCount: 1 };

const work: Work = buildWork({
  id: newWork.id,
  title: newWork.title,
  physicalPath: "/audio/work-1",
  totalDurationSec: 120,
});

function scanSnapshot(title: string): WorkEditSnapshot {
  return buildWorkEditSnapshotOf({ ...work, title });
}

const scanRecord: ScanRecord = buildScanRecord();

const detectedDlsiteTitle = "検出済みDLsiteタイトル";
const candidateDetected: ScanCandidate = buildScanCandidate({
  path: "dlsite/検出済み作品",
  inferredTitle: "検出済み作品",
  audioFileCount: 2,
  audioBreakdown: [{ extension: "mp3", count: 2 }],
  rjCode: "RJ100001",
  dlsite: { state: "fetched", title: detectedDlsiteTitle, cover: null },
});
const candidateUndetected: ScanCandidate = buildScanCandidate({
  path: "dlsite/未検出作品",
  inferredTitle: "未検出作品",
});

function createRunningJob(
  progress: ScanJobSnapshot["progress"] = { phase: "registering", processed: 3, total: 12 },
): ScanJobSnapshot {
  return {
    id: "job-1",
    status: "running",
    createdAt: "2026-01-01T00:00:00.000Z",
    startedAt: "2026-01-01T00:00:00.000Z",
    finishedAt: null,
    progress,
    error: null,
  };
}

type ModalOverrides = Partial<Parameters<typeof ScanModal>[0]> & {
  /** 新規作品・更新済みの記録は SCAN_QUERY_KEYS.last()、要対応は SCAN_QUERY_KEYS.diagnostics() の query cache から読まれる */
  record?: ScanRecord;
  diagnostics?: ScanDiagnostics;
  /** 候補は GET /scan/candidates 由来の query cache から読まれる */
  candidates?: ScanCandidate[];
  /** サイドバーの新規作品の件数。省略時は登録済みの新規作品の数 */
  newCount?: number;
  /** 起動後にスキャンが完了していない候補の応答にする */
  scanNotCompleted?: boolean;
  /** 読み込み中のまま（キャッシュを持たない）にする問い合わせ */
  unseeded?: ("candidates" | "diagnostics" | "record")[];
};

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
}

function seedScanQueries(
  queryClient: QueryClient,
  {
    record,
    candidates,
    diagnostics,
    newCount,
    scanNotCompleted,
  }: {
    record?: ScanRecord;
    candidates?: ScanCandidate[];
    diagnostics?: ScanDiagnostics;
    newCount?: number;
    scanNotCompleted?: boolean;
  },
) {
  queryClient.setQueryData(WORK_QUERY_KEYS.scanNewCount(), newCount ?? worksById.size);
  if (record !== undefined) {
    queryClient.setQueryData(SCAN_QUERY_KEYS.last(), record);
  }
  if (candidates !== undefined) {
    queryClient.setQueryData(SCAN_QUERY_KEYS.candidates(), {
      scanCompleted: !scanNotCompleted,
      candidates,
    });
  } else if (queryClient.getQueryData(SCAN_QUERY_KEYS.candidates()) === undefined) {
    queryClient.setQueryData(SCAN_QUERY_KEYS.candidates(), { scanCompleted: true, candidates: [] });
  }
  // 要対応の診断（常に最新を購読する）。未シードだとテストごとに実fetchへ
  // 落ちてしまうため、明示的な指定がなければ空で固定する。
  if (diagnostics !== undefined) {
    queryClient.setQueryData(SCAN_QUERY_KEYS.diagnostics(), diagnostics);
  } else if (queryClient.getQueryData(SCAN_QUERY_KEYS.diagnostics()) === undefined) {
    queryClient.setQueryData(SCAN_QUERY_KEYS.diagnostics(), buildScanDiagnostics());
  }
}

async function openTab(name: string) {
  await userEvent.click(screen.getByRole("tab", { name: new RegExp(`^${name}`) }));
}

function renderModal(
  overrides: ModalOverrides = {},
  scanState: { job?: ScanJobSnapshot | null } = {},
) {
  const store = createStore();
  const scanJob = createFakeScanJobStore({ job: scanState.job ?? null });
  const onStart = scanJob.start;
  const onCancel = scanJob.cancel;
  store.set(scanJobStoreAtom, scanJob);

  const { record, candidates, diagnostics, newCount, scanNotCompleted, unseeded, ...rest } =
    overrides;
  serverCandidates = candidates ?? [];
  const queryClient = createTestQueryClient();
  seedScanQueries(queryClient, {
    record: record !== undefined ? record : scanRecord,
    candidates,
    diagnostics,
    newCount,
    scanNotCompleted,
  });
  if (unseeded?.includes("candidates")) {
    queryClient.removeQueries({ queryKey: SCAN_QUERY_KEYS.candidates() });
  }
  if (unseeded?.includes("record")) {
    queryClient.removeQueries({ queryKey: SCAN_QUERY_KEYS.last() });
  }
  if (unseeded?.includes("diagnostics")) {
    queryClient.removeQueries({ queryKey: SCAN_QUERY_KEYS.diagnostics() });
  }

  const modalProps = {
    lastScanTime: null,
    onClose: vi.fn(),
    onOpenFiles: vi.fn(),
    onOpenWorkDetail: vi.fn(),
    ...rest,
  };

  // トーストはGlobalToastが描画するため、ScanModal・UnregisteredTabが出す通知を
  // 目に見える形で検証するにはGlobalToastも一緒に描画する。
  const globalToast = () => createElement(GlobalToast);

  const view = render(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(
        JotaiProvider,
        { store },
        createElement(Fragment, null, createElement(ScanModal, modalProps), globalToast()),
      ),
    ),
    { wrapper: PresenceWrapper },
  );

  const rerenderModal = (newOverrides: ModalOverrides = {}) => {
    const {
      record: newRecord,
      candidates: newCandidates,
      diagnostics: newDiagnostics,
      newCount: newNewCount,
      ...newRest
    } = newOverrides;
    seedScanQueries(queryClient, {
      record: newRecord,
      candidates: newCandidates,
      diagnostics: newDiagnostics,
      newCount: newNewCount,
    });
    view.rerender(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(
          JotaiProvider,
          { store },
          createElement(
            Fragment,
            null,
            createElement(ScanModal, { ...modalProps, ...newRest }),
            globalToast(),
          ),
        ),
      ),
    );
  };

  return { ...view, store, scanJob, onStart, onCancel, rerenderModal, queryClient };
}

describe("ScanModal", () => {
  it("タイトル編集中のEscapeは編集の取り消しだけで、モーダルは閉じない。編集していないときのEscapeは閉じる", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    await openTab("新規作品");
    await waitForListed(newWork.title);
    fireEvent.click(screen.getByText(newWork.title));
    expect(screen.getByDisplayValue(newWork.title)).toBeInTheDocument();

    await pressEscape();
    expect(screen.queryByDisplayValue(newWork.title)).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    await pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("×ボタンはモーダルを閉じる（タイトル編集中でも）", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    await openTab("新規作品");
    await waitForListed(newWork.title);
    fireEvent.click(screen.getByText(newWork.title));
    expect(screen.getByDisplayValue(newWork.title)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("backdropクリックはモーダルを閉じる", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    await pressBackdrop();

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("パネル内側のクリックではモーダルを閉じない", () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    fireEvent.click(screen.getByRole("heading", { name: "スキャン" }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("実行中はフェーズと進捗を表示し、中止ボタンを表示する", () => {
    const onClose = vi.fn();
    const { onCancel } = renderModal(
      { onClose },
      {
        job: createRunningJob({ phase: "registering", processed: 3, total: 12 }),
      },
    );

    expect(screen.getByRole("dialog", { name: "スキャン" })).toBeInTheDocument();
    expect(screen.getByText("作品を登録中")).toBeInTheDocument();
    expect(screen.getByText("3/12")).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "スキャン" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "スキャンを中止" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("サイドバーの「スキャン」で差分スキャンを始め、集計行と「再スキャン」は無い", () => {
    const { onStart } = renderModal({ record: scanRecord });

    expect(screen.queryByText("ライブラリ全体")).toBeNull();
    expect(screen.queryByText("更新なし")).toBeNull();
    expect(screen.queryByRole("button", { name: "再スキャン" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "スキャン" }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledWith();
  });

  it("▾のメニューの「すべての作品を読み直す」で全件スキャンを始める", async () => {
    const { onStart } = renderModal({ record: scanRecord });

    await userEvent.click(screen.getByRole("button", { name: "スキャンの方法" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "すべての作品を読み直す" }));
    expect(onStart).toHaveBeenCalledExactlyOnceWith({ full: true });
  });

  it("縦タブは未登録・要対応・新規作品・更新済みの順で、すべてのタブに件数を出す", () => {
    renderModal({
      candidates: [candidateDetected, candidateUndetected],
      diagnostics: buildScanDiagnostics({ unreadablePaths: [workspacePath("locked")] }),
      newCount: 3,
      record: buildScanRecord({
        updatedWorks: [{ workId: "w1", changes: [{ kind: "meta" }] }],
      }),
    });

    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.getAttribute("aria-label"))).toEqual([
      "未登録（2件）",
      "要対応（1件）",
      "新規作品（3件）",
      "更新済み（1件）",
    ]);
  });

  it("要対応の件数は行方不明も数える", () => {
    const missing = { workId: "m1", title: "m1", previousPath: workspacePath("m1") };
    renderModal({
      diagnostics: buildScanDiagnostics({
        missingWorks: [missing],
        unreadablePaths: [workspacePath("locked")],
        dataIntegrityWorks: [{ workId: "w1", title: "壊れた作品" }],
      }),
    });
    expect(screen.getByRole("tab", { name: "要対応（3件）" })).toBeInTheDocument();
  });

  it("件数は0件のときは出さない", () => {
    renderModal({ candidates: [], newCount: 0 });

    for (const name of ["未登録", "要対応", "新規作品", "更新済み"]) {
      expect(screen.getByRole("tab", { name })).toBeInTheDocument();
    }
  });

  it("選択中のタブでも件数を消さない", async () => {
    renderModal({ candidates: [candidateDetected, candidateUndetected] });
    expect(screen.getByRole("tab", { name: "未登録（2件）", selected: true })).toBeInTheDocument();

    await openTab("新規作品");
    expect(screen.getByRole("tab", { name: "未登録（2件）" })).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "新規作品（1件）", selected: true }),
    ).toBeInTheDocument();
  });

  describe("縦タブのキー操作", () => {
    const tabNames = () => screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"));

    it("Tab で選択中のタブだけに止まり、上下の矢印でフォーカスだけが動いて Enter で選択される", async () => {
      renderModal({ candidates: [candidateDetected], newCount: 2 });
      const user = userEvent.setup();
      const selected = screen.getByRole("tab", { selected: true });
      expect(screen.getAllByRole("tab").filter((tab) => tab.tabIndex === 0)).toEqual([selected]);

      await user.click(selected);
      await user.keyboard("{ArrowDown}");
      await waitFor(() => expect(screen.getByRole("tab", { name: /^要対応/ })).toHaveFocus());
      expect(screen.getByRole("tab", { name: /^未登録/, selected: true })).toBeInTheDocument();

      await user.keyboard("{ArrowDown}");
      await waitFor(() => expect(screen.getByRole("tab", { name: /^新規作品/ })).toHaveFocus());
      await user.keyboard("{Enter}");
      expect(
        await screen.findByRole("tab", { name: /^新規作品/, selected: true }),
      ).toBeInTheDocument();
    });

    it("Home・End で端へ、端からの矢印で反対側の端へ巡る", async () => {
      renderModal({ candidates: [candidateDetected], newCount: 2 });
      const user = userEvent.setup();
      await user.click(screen.getByRole("tab", { selected: true }));
      const names = tabNames();

      await user.keyboard("{End}");
      await waitFor(() => expect(screen.getByRole("tab", { name: names.at(-1)! })).toHaveFocus());
      await user.keyboard("{ArrowDown}");
      await waitFor(() => expect(screen.getByRole("tab", { name: names[0]! })).toHaveFocus());
      await user.keyboard("{ArrowUp}");
      await waitFor(() => expect(screen.getByRole("tab", { name: names.at(-1)! })).toHaveFocus());
      await user.keyboard("{Home}");
      await waitFor(() => expect(screen.getByRole("tab", { name: names[0]! })).toHaveFocus());
    });
  });

  it("件数の有無でタブの行の高さが変わらないよう、件数の場所を常に確保する", () => {
    renderModal({ candidates: [candidateDetected] });

    const slots = screen.getAllByRole("tab").map((tab) => tab.lastElementChild);
    for (const slot of slots) expect(slot).toHaveClass("h-[18px]");
  });

  describe("一覧の状態", () => {
    const tabpanel = () => screen.getByRole("tabpanel");
    // 初回読み込みが LOADING_DELAY_MS を超えると、読み込み表示のあいだはタブパネルが無い
    const findTabpanel = () => screen.findByRole("tabpanel");

    it("未登録は、起動後にスキャンが完了していなければ、候補が0件でも「スキャン結果はまだありません」を出す", () => {
      renderModal({ candidates: [], newCount: 0, scanNotCompleted: true });

      expect(within(tabpanel()).getByText("スキャン結果はまだありません")).toBeInTheDocument();
      expect(within(tabpanel()).queryByText("未登録の候補はありません")).toBeNull();
      expect(within(within(tabpanel()).getByRole("status")).queryByRole("button")).toBeNull();
    });

    it("未登録は、スキャンが完了して候補が0件なら「未登録の候補はありません」を出す", () => {
      renderModal({ candidates: [], newCount: 0 });

      expect(within(tabpanel()).getByText("未登録の候補はありません")).toBeInTheDocument();
      expect(within(within(tabpanel()).getByRole("status")).queryByRole("button")).toBeNull();
    });

    it("未登録は、候補を読み込めていないあいだは空の表示を出さない", async () => {
      mockApi({
        "GET /api/scan/candidates": () => new Promise<never>(() => {}),
        "GET /api/scan/candidates/exclusions": { exclusions: [] },
        "GET /api/scan/last": () => scanRecord,
        "GET /api/scan/diagnostics": buildScanDiagnostics(),
        "GET /api/smart-folders/:id/works": () => buildWorksPage([], { total: 0 }),
      });
      renderModal({ unseeded: ["candidates"], newCount: 0 });
      await openTab("未登録");

      expect(await within(await findTabpanel()).findByText("読み込み中...")).toBeInTheDocument();
      expect(within(tabpanel()).queryByText("未登録の候補はありません")).toBeNull();
    });

    it("未登録は、候補の取得に失敗したら読み込み失敗を出し、再試行で候補を出す", async () => {
      let fail = true;
      mockApi({
        "GET /api/scan/candidates": () =>
          fail
            ? apiError(500, "internal", "失敗")
            : { scanCompleted: true, candidates: [candidateDetected] },
        "GET /api/scan/candidates/exclusions": { exclusions: [] },
        "GET /api/scan/last": () => scanRecord,
        "GET /api/scan/diagnostics": buildScanDiagnostics(),
        "GET /api/smart-folders/:id/works": () => buildWorksPage([], { total: 0 }),
      });
      const { queryClient } = renderModal({ unseeded: ["candidates"], newCount: 0 });
      await act(async () => {
        await refreshScanCandidates(queryClient).catch(() => undefined);
      });

      expect(
        await within(await findTabpanel()).findByText("読み込みに失敗しました"),
      ).toBeInTheDocument();
      expect(within(tabpanel()).queryByText("未登録の候補はありません")).toBeNull();

      fail = false;
      fireEvent.click(within(tabpanel()).getByRole("button", { name: "再試行" }));
      await waitFor(() => expect(screen.getByRole("tab", { name: "未登録（1件）" })).toBeTruthy());
      await showUnregisteredList();
      expect(within(tabpanel()).getByText("検出済みDLsiteタイトル")).toBeInTheDocument();
    });

    it("要対応は、スキャン前でも「スキャン結果はまだありません」を出さず、0件を出す", async () => {
      renderModal({
        candidates: [],
        newCount: 0,
        scanNotCompleted: true,
        record: buildScanRecord({ finishedAt: null }),
      });
      await openTab("要対応");

      expect(within(tabpanel()).getByText("要対応の項目はありません")).toBeInTheDocument();
      expect(within(tabpanel()).queryByText("スキャン結果はまだありません")).toBeNull();
    });

    it("要対応は、診断を読み込めていないあいだは空の表示を出さない", async () => {
      mockApi({
        "GET /api/scan/candidates/exclusions": { exclusions: [] },
        "GET /api/scan/diagnostics": () => new Promise<never>(() => {}),
      });
      renderModal({ unseeded: ["diagnostics"], candidates: [candidateDetected] });
      await openTab("要対応");

      expect(await within(tabpanel()).findByText("読み込み中...")).toBeInTheDocument();
      expect(within(tabpanel()).queryByText("要対応の項目はありません")).toBeNull();
    });

    it("更新済みは、記録を読み込めていないあいだ、スケルトンと列見出しだけで件数0のチップ行を出さない", async () => {
      mockApi({
        "GET /api/scan/candidates": () => ({ scanCompleted: true, candidates: [] }),
        "GET /api/scan/candidates/exclusions": { exclusions: [] },
        "GET /api/scan/last": () => new Promise<never>(() => {}),
        "GET /api/scan/diagnostics": buildScanDiagnostics(),
        "GET /api/smart-folders/:id/works": () => buildWorksPage([], { total: 0 }),
      });
      renderModal({ unseeded: ["record"], candidates: [candidateDetected], newCount: 0 });
      await openTab("更新済み");

      expect(await within(tabpanel()).findByText("読み込み中...")).toBeInTheDocument();
      expect(within(tabpanel()).getByRole("columnheader", { name: "作品" })).toBeInTheDocument();
      expect(within(tabpanel()).queryByRole("button", { name: /すべて/ })).toBeNull();
    });

    it("新規作品と更新済みは、記録の完了時刻がなければ「スキャン結果はまだありません」を出す", async () => {
      renderModal({ record: buildScanRecord({ finishedAt: null }), newCount: 0 });

      await openTab("新規作品");
      expect(
        await within(tabpanel()).findByText("スキャン結果はまだありません"),
      ).toBeInTheDocument();
      await openTab("更新済み");
      expect(
        await within(tabpanel()).findByText("スキャン結果はまだありません"),
      ).toBeInTheDocument();
    });

    it("新規作品と更新済みは、スキャンが完了して0件ならそれぞれの0件を出す", async () => {
      worksById.clear();
      renderModal({ newCount: 0, candidates: [] });

      await openTab("新規作品");
      expect(await within(tabpanel()).findByText("新規作品はありません")).toBeInTheDocument();
      await openTab("更新済み");
      expect(await within(tabpanel()).findByText("更新済みの作品はありません")).toBeInTheDocument();
    });
  });

  describe("着地タブ", () => {
    const selectedTab = () => screen.getByRole("tab", { selected: true }).textContent;

    it("開いたときは件数のあるタブを未登録、要対応、新規作品、更新済みの順に探す", () => {
      const attention = buildScanDiagnostics({ unreadablePaths: [workspacePath("locked")] });
      const updated = buildScanRecord({
        updatedWorks: [{ workId: "w1", changes: [{ kind: "meta" }] }],
      });

      renderModal({ candidates: [candidateDetected], diagnostics: attention, newCount: 1 });
      expect(selectedTab()).toContain("未登録");
      cleanup();

      renderModal({ candidates: [], diagnostics: attention, newCount: 1 });
      expect(selectedTab()).toContain("要対応");
      cleanup();

      renderModal({ candidates: [], newCount: 1, record: updated });
      expect(selectedTab()).toContain("新規作品");
      cleanup();

      renderModal({ candidates: [], newCount: 0, record: updated });
      expect(selectedTab()).toContain("更新済み");
      cleanup();

      renderModal({ candidates: [], newCount: 0 });
      expect(selectedTab()).toContain("未登録");
    });

    it("件数が読めてから着地し、読めたあとは件数が変わっても勝手に移らない", async () => {
      mockApi({ "GET /api/scan/diagnostics": () => new Promise<never>(() => {}) });
      const { queryClient } = renderModal({
        unseeded: ["diagnostics"],
        candidates: [],
        newCount: 0,
      });
      expect(screen.queryByRole("tab", { selected: true })).toBeNull();

      act(() => {
        queryClient.setQueryData(
          SCAN_QUERY_KEYS.diagnostics(),
          buildScanDiagnostics({ unreadablePaths: [workspacePath("locked")] }),
        );
      });
      await waitFor(() => expect(selectedTab()).toContain("要対応"));

      act(() => {
        queryClient.setQueryData(WORK_QUERY_KEYS.scanNewCount(), 5);
      });
      expect(selectedTab()).toContain("要対応");
    });

    it("候補が1件以上あれば、他の件数を待たずに未登録へ着地する", () => {
      mockApi({
        "GET /api/scan/candidates/exclusions": { exclusions: [] },
        "GET /api/scan/diagnostics": () => new Promise<never>(() => {}),
      });
      renderModal({ unseeded: ["diagnostics"], candidates: [candidateDetected] });
      expect(selectedTab()).toContain("未登録");
    });

    it("着地が決まるあいだ、パネルは200msまで空で、超えたらスケルトンを出す", async () => {
      mockApi({ "GET /api/scan/diagnostics": () => new Promise<never>(() => {}) });
      renderModal({ unseeded: ["diagnostics"], candidates: [], newCount: 0 });
      expect(screen.queryByRole("tab", { selected: true })).toBeNull();
      expect(screen.queryByRole("tabpanel")).toBeNull();
      expect(screen.queryByText("読み込み中...")).toBeNull();
      expect(await screen.findByText("読み込み中...")).toBeInTheDocument();
      expect(screen.queryByRole("tabpanel")).toBeNull();
    });

    it("読み込み失敗は件数不明として扱い、残りの件数で着地を決める", async () => {
      const attention = buildScanDiagnostics({ unreadablePaths: [workspacePath("locked")] });
      const failing = (route: string) =>
        mockApi({
          "GET /api/scan/candidates": { scanCompleted: true, candidates: [] },
          "GET /api/scan/diagnostics": attention,
          "GET /api/scan/last": scanRecord,
          "GET /api/settings": buildSettings(),
          "GET /api/smart-folders/:id/works": () => buildWorksPage([], { total: 0 }),
          [route]: () => apiError(500, "internal", "失敗"),
        });

      failing("GET /api/scan/diagnostics");
      renderModal({ unseeded: ["diagnostics"], candidates: [], newCount: 3 });
      await waitFor(() => expect(selectedTab()).toContain("新規作品"));
      cleanup();

      failing("GET /api/scan/last");
      renderModal({ unseeded: ["record"], candidates: [], diagnostics: attention, newCount: 0 });
      await waitFor(() => expect(selectedTab()).toContain("要対応"));
      cleanup();

      failing("GET /api/scan/candidates");
      const { queryClient } = renderModal({
        unseeded: ["candidates"],
        candidates: undefined,
        diagnostics: attention,
        newCount: 0,
      });
      await act(async () => {
        await refreshScanCandidates(queryClient).catch(() => undefined);
      });
      await waitFor(() => expect(selectedTab()).toContain("要対応"));
    });

    it("スキャンの完了では、今のタブが空のときだけ着地の規則で移る", async () => {
      const { queryClient, store } = renderModal({
        candidates: [],
        newCount: 0,
        record: buildScanRecord({ finishedAt: null }),
      });
      expect(selectedTab()).toContain("未登録");

      act(() => {
        queryClient.setQueryData(WORK_QUERY_KEYS.scanNewCount(), 2);
      });
      await screen.findByRole("tab", { name: "新規作品（2件）" });
      act(() => {
        store.set(scanResultsRefreshedAtom, (count) => count + 1);
      });

      expect(selectedTab()).toContain("新規作品");
    });

    it("完了時に要対応の診断が未読なら、読めてから移る", async () => {
      mockApi({
        "GET /api/scan/candidates/exclusions": { exclusions: [] },
        "GET /api/scan/diagnostics": () => new Promise<never>(() => {}),
      });
      const { queryClient, store } = renderModal({
        unseeded: ["diagnostics"],
        candidates: [candidateDetected],
      });
      expect(selectedTab()).toContain("未登録");

      act(() => {
        queryClient.setQueryData(SCAN_QUERY_KEYS.candidates(), {
          scanCompleted: true,
          candidates: [],
        });
        store.set(scanResultsRefreshedAtom, (count) => count + 1);
      });
      expect(selectedTab()).toContain("未登録");

      act(() => {
        queryClient.setQueryData(
          SCAN_QUERY_KEYS.diagnostics(),
          buildScanDiagnostics({ unreadablePaths: [workspacePath("locked")] }),
        );
      });
      await waitFor(() => expect(selectedTab()).toContain("要対応"));
    });

    it("移動を持ち越しているあいだに手でタブを選んだら、そのタブから移さない", async () => {
      mockApi({
        "GET /api/scan/candidates/exclusions": { exclusions: [] },
        "GET /api/scan/diagnostics": () => new Promise<never>(() => {}),
        "GET /api/scan/last": scanRecord,
        "GET /api/settings": buildSettings(),
        "GET /api/smart-folders/:id/works": () => buildWorksPage([], { total: 0 }),
      });
      const { queryClient, store } = renderModal({
        unseeded: ["diagnostics"],
        candidates: [candidateDetected],
      });
      act(() => {
        queryClient.setQueryData(SCAN_QUERY_KEYS.candidates(), {
          scanCompleted: true,
          candidates: [],
        });
        store.set(scanResultsRefreshedAtom, (count) => count + 1);
      });
      await openTab("更新済み");
      expect(selectedTab()).toContain("更新済み");

      act(() => {
        queryClient.setQueryData(
          SCAN_QUERY_KEYS.diagnostics(),
          buildScanDiagnostics({ unreadablePaths: [workspacePath("locked")] }),
        );
      });
      await screen.findByRole("tab", { name: /^要対応/ });
      expect(selectedTab()).toContain("更新済み");
    });

    it("スキャンの完了でも、今のタブに件数があれば移らない", async () => {
      const { queryClient, store } = renderModal({ candidates: [candidateDetected], newCount: 0 });

      act(() => {
        queryClient.setQueryData(WORK_QUERY_KEYS.scanNewCount(), 2);
      });
      await screen.findByRole("tab", { name: "新規作品（2件）" });
      act(() => {
        store.set(scanResultsRefreshedAtom, (count) => count + 1);
      });

      expect(selectedTab()).toContain("未登録");
    });
  });

  it("最終スキャンの日時を年入りで出す", () => {
    renderModal({ lastScanTime: new Date(2026, 10, 8, 17, 49).toISOString() });

    expect(screen.getByText("最終スキャン")).toBeInTheDocument();
    expect(screen.getByText("2026/11/08 17:49")).toBeInTheDocument();
  });

  describe("状態欄の終端", () => {
    const FINISHED_AT = new Date(2026, 10, 20, 14, 2).toISOString();
    const terminal = (overrides: Partial<ScanJobSnapshot>): ScanJobSnapshot => ({
      ...createRunningJob(),
      finishedAt: FINISHED_AT,
      ...overrides,
    });

    it("まだスキャンしていないときは見出しを変え、スキャンボタンは主ボタンの見た目になる", () => {
      renderModal({ lastScanTime: null, record: buildScanRecord({ finishedAt: null }) });

      expect(screen.getByText("まだスキャンしていません")).toBeInTheDocument();
      expect(screen.queryByText("最終スキャン")).toBeNull();
      expect(screen.getByRole("button", { name: "スキャン" })).toHaveClass("bg-ink-0");
    });

    it("主ボタンの条件は永続の最終スキャン日時ではなく、起動後にスキャンが完了したかで決まる", () => {
      renderModal({ lastScanTime: FINISHED_AT, record: buildScanRecord({ finishedAt: null }) });

      expect(screen.getByText("最終スキャン")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "スキャン" })).toHaveClass("bg-ink-0");
    });

    it("スキャン済みのスキャンボタンは主ボタンの見た目にしない", () => {
      renderModal({ lastScanTime: FINISHED_AT });

      expect(screen.getByRole("button", { name: "スキャン" })).not.toHaveClass("bg-ink-0");
    });

    it("実行中から完了への遷移を見ていたときだけ、完了が一時的に出てから最終スキャンへ戻る", async () => {
      vi.useFakeTimers();
      try {
        const { scanJob } = renderModal(
          { lastScanTime: "2026-01-01T00:00:00.000Z" },
          { job: createRunningJob() },
        );

        act(() => {
          const finished = terminal({ status: "completed" });
          scanJob.setState({ job: finished, error: null });
          scanJob.emit({ type: "terminal", job: finished });
        });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(400);
        });

        expect(screen.getByText("スキャン完了")).toBeInTheDocument();
        expect(screen.getByText("2026/11/20 14:02")).toBeInTheDocument();
        expect(screen.queryByText("最終スキャン")).toBeNull();

        await act(async () => {
          await vi.advanceTimersByTimeAsync(2050);
        });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(50);
        });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(500);
        });
        expect(screen.queryByText("スキャン完了")).toBeNull();
        expect(screen.getByText("最終スキャン")).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    it("開いた時点で完了済みのジョブは完了を出さない", () => {
      renderModal({}, { job: terminal({ status: "completed" }) });

      expect(screen.queryByText("スキャン完了")).toBeNull();
    });

    it("中止受付中は中止ボタンを押せない", () => {
      const { onCancel } = renderModal(
        {},
        { job: { ...createRunningJob(), status: "cancelling" } },
      );

      expect(screen.getByText("中止しています…")).toBeInTheDocument();
      const button = screen.getByRole("button", { name: "スキャンを中止" });
      expect(button).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(button);
      expect(onCancel).not.toHaveBeenCalled();
    });

    it("中止では完了を出さず、中止と日時を残してスキャンできる", async () => {
      const { scanJob } = renderModal({}, { job: createRunningJob() });

      act(() => {
        scanJob.setState({ job: terminal({ status: "cancelled" }), error: null });
      });

      expect(await screen.findByText("スキャンを中止しました")).toBeInTheDocument();
      expect(screen.getByText("2026/11/20 14:02")).toBeInTheDocument();
      expect(screen.queryByText("スキャン完了")).toBeNull();
      expect(await screen.findByRole("button", { name: "スキャン" })).toBeInTheDocument();
    });

    it("失敗では完了を出さず、短い理由と再試行を出す。再試行で新しいスキャンを始める", async () => {
      const { scanJob, onStart } = renderModal({}, { job: createRunningJob() });

      act(() => {
        scanJob.setState({
          job: terminal({ status: "failed", error: "フォルダーが見つかりません" }),
          error: null,
        });
      });

      expect(await screen.findByText("スキャンできませんでした")).toBeInTheDocument();
      expect(screen.getByText("フォルダーが見つかりません")).toHaveAttribute(
        "title",
        "フォルダーが見つかりません",
      );
      expect(screen.queryByText("スキャン完了")).toBeNull();
      fireEvent.click(await screen.findByRole("button", { name: "再試行" }));
      expect(onStart).toHaveBeenCalledTimes(1);
    });

    it("状態が切り替わっても、見出しが同時に2つ出ない", async () => {
      const { scanJob } = renderModal({}, { job: createRunningJob() });
      expect(screen.getByText("スキャン中")).toBeInTheDocument();

      act(() => {
        scanJob.setState({ job: terminal({ status: "failed", error: "x" }), error: null });
      });

      await waitFor(() => expect(screen.getByText("スキャンできませんでした")).toBeInTheDocument());
      expect(screen.queryByText("スキャン中")).toBeNull();
    });
  });

  it("新規作品は記録の絞り込み（scanRecord=new）で取得し、getWorkを呼ばない", async () => {
    const workA = { id: "work-a", title: "作品A", trackCount: 2 };
    worksById.set(workA.id, toListItem(workA.id, workA.title, workA.trackCount));

    renderModal();
    await openTab("新規作品");
    await waitForListed(workA.title);
    expect(screen.getByText(newWork.title)).toBeInTheDocument();

    expect(api.requestsTo("GET /api/works/:id")).toHaveLength(0);
    expect(scanRecordQueries().length).toBeGreaterThan(0);
  });

  it("新規作品が1ページを超えても見える行だけ描画し、末尾に近づくと次のページを取得する", async () => {
    const manyIds = Array.from({ length: 999 }, (_, i) => `work-many-${i}`);
    for (const id of manyIds) worksById.set(id, toListItem(id, `題名${id}`, 1));

    renderModal();
    await openTab("新規作品");
    await waitForListed("題名work-many-0");

    const rows = screen.getAllByRole("row");
    expect(rows.length).toBeLessThan(40);
    expect(scanRecordQueries().map((request) => request.url.searchParams.get("page"))).toEqual([
      "1",
    ]);

    const scroller = screen
      .getByRole("table", { name: "新規作品" })
      .querySelector<HTMLElement>(".overflow-y-auto");
    if (!scroller) throw new Error("scroller not found");
    scroller.scrollTop = 54 * 495;
    fireEvent.scroll(scroller);

    await waitFor(() =>
      expect(scanRecordQueries().map((request) => request.url.searchParams.get("page"))).toEqual([
        "1",
        "2",
      ]),
    );
  });

  it("新規作品一覧の取得に失敗したときエラーを表示する", async () => {
    worksByIdFails = true;

    renderModal();
    await openTab("新規作品");

    await waitFor(() => expect(screen.getByText("読み込みに失敗しました")).toBeInTheDocument());
    expect(screen.queryByText(newWork.title)).toBeNull();

    worksByIdFails = false;
    fireEvent.click(screen.getByRole("button", { name: "再試行" }));
    await waitForListed(newWork.title);
  });

  it("タイトル保存に失敗したときエラーを表示し、ローカル表示は更新されない", async () => {
    patchWorkSourceReply = unstructuredServerError;
    renderModal();
    await openTab("新規作品");

    await waitForListed(newWork.title);
    fireEvent.click(screen.getByText(newWork.title));
    const input = screen.getByDisplayValue(newWork.title);
    fireEvent.change(input, { target: { value: "新しいタイトル" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(screen.getByText("タイトルの保存に失敗しました")).toBeInTheDocument(),
    );
    // 失敗時はローカルの表示名を更新せず、入力欄は編集状態のまま残る（再試行可能）
    expect(screen.getByDisplayValue("新しいタイトル")).toBeInTheDocument();
    expect(screen.queryByText(newWork.title)).toBeNull();
  });

  it("タイトル保存に成功したとき表示名が更新され編集モードが閉じる", async () => {
    renderModal();
    await openTab("新規作品");

    await waitForListed(newWork.title);
    fireEvent.click(screen.getByText(newWork.title));
    const input = screen.getByDisplayValue(newWork.title);
    fireEvent.change(input, { target: { value: "新しいタイトル" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(screen.getByText("新しいタイトル")).toBeInTheDocument());
    expect(screen.queryByDisplayValue("新しいタイトル")).toBeNull();
  });

  it("タイトル保存に成功すると正本キャッシュを更新し、一覧クエリを再取得する", async () => {
    const { queryClient } = renderModal();
    await openTab("新規作品");

    await waitForListed(newWork.title);
    const searchCallsBefore = scanRecordQueries().length;
    fireEvent.click(screen.getByText(newWork.title));
    const input = screen.getByDisplayValue(newWork.title);
    fireEvent.change(input, { target: { value: "新しいタイトル" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(screen.getByText("新しいタイトル")).toBeInTheDocument());

    expect(queryClient.getQueryData(WORK_QUERY_KEYS.source(newWork.id))).toMatchObject({
      title: "新しいタイトル",
    });
    expect(scanRecordQueries().length).toBeGreaterThan(searchCallsBefore);
    const cachedList = queryClient.getQueryData<InfiniteData<WorksPage>>([
      ...WORK_QUERY_KEYS.list({ scanRecord: "new" }),
      "scanRecord",
    ]);
    expect(cachedList?.pages[0]?.items[0]?.title).toBe("新しいタイトル");
  });

  it("空文字・空白のみのタイトルは保存されず編集モードだけ閉じる", async () => {
    renderModal();
    await openTab("新規作品");

    await waitForListed(newWork.title);
    fireEvent.click(screen.getByText(newWork.title));
    const input = screen.getByDisplayValue(newWork.title);
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(api.requestsTo("PATCH /api/works/:id")).toHaveLength(0);
    expect(screen.getByText(newWork.title)).toBeInTheDocument();
  });

  it("登録リクエストは候補のパスだけを送り（RJコードはサーバーが持つ）、全件登録で新規作品へ自動遷移する", async () => {
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [
        { path: candidateDetected.path, workId: "w-detected", coverSkipped: null },
        { path: candidateUndetected.path, workId: "w-undetected", coverSkipped: null },
      ],
    });
    renderModal({
      candidates: [candidateDetected, candidateUndetected],
    });

    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    await expect.poll(() => unregistered.textContent).toContain(candidateDetected.inferredTitle);

    fireEvent.click(within(unregistered).getByRole("button", { name: "2件を追加" }));

    await waitFor(() =>
      expect(api.requestsTo("POST /api/scan/candidates/register")).toHaveLength(1),
    );
    expect(api.requestsTo("POST /api/scan/candidates/register")[0]?.body).toEqual({
      paths: [candidateDetected.path, candidateUndetected.path],
      apply: { title: true, cover: true, tags: true, url: true },
    });

    await waitFor(() =>
      expect(screen.getByRole("tabpanel", { name: /^新規作品/ })).toBeInTheDocument(),
    );
  });

  it("未登録のパネルにフォーカスがあるまま全件追加すると、新規作品のタブへフォーカスが移る", async () => {
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [{ path: candidateDetected.path, workId: "w-detected", coverSkipped: null }],
    });
    renderModal({ candidates: [candidateDetected] });
    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    const add = within(unregistered).getByRole("button", { name: "1件を追加" });
    add.focus();
    fireEvent.click(add);

    await waitFor(() => expect(screen.getByRole("tab", { name: /^新規作品/ })).toHaveFocus());
  });

  it("追加の途中で新規作品へ移ってフォーカスを置いたなら、全件追加が終わってもフォーカスを奪わない", async () => {
    let release!: () => void;
    registerGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    onTestFinished(() => {
      registerGate = null;
    });
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [{ path: candidateDetected.path, workId: "w-detected", coverSkipped: null }],
    });
    renderModal({ candidates: [candidateDetected] });
    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    fireEvent.click(within(unregistered).getByRole("button", { name: "1件を追加" }));
    await waitFor(() =>
      expect(api.requestsTo("POST /api/scan/candidates/register")).toHaveLength(1),
    );
    await openTab("新規作品");
    await waitForListed(newWork.title);
    fireEvent.click(screen.getByText(newWork.title));
    const input = screen.getByDisplayValue(newWork.title);
    input.focus();

    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    await waitFor(() => expect(screen.getByText(/を追加しました/)).toBeInTheDocument());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    expect(input).toHaveFocus();
  });

  it("追加の途中で別のタブへ移ったなら、全件追加が終わってもそのタブのままでフォーカスも動かない", async () => {
    let release!: () => void;
    registerGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    onTestFinished(() => {
      registerGate = null;
    });
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [{ path: candidateDetected.path, workId: "w-detected", coverSkipped: null }],
    });
    renderModal({ candidates: [candidateDetected] });
    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    fireEvent.click(within(unregistered).getByRole("button", { name: "1件を追加" }));
    await waitFor(() =>
      expect(api.requestsTo("POST /api/scan/candidates/register")).toHaveLength(1),
    );
    await openTab("要対応");
    const attention = screen.getByRole("tab", { name: /^要対応/ });
    attention.focus();

    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    await waitFor(() => expect(screen.getByText(/を追加しました/)).toBeInTheDocument());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    expect(attention).toHaveAttribute("aria-selected", "true");
    expect(attention).toHaveFocus();
  });

  it("全件追加に成功したときは警告トーストを出さない", async () => {
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [{ path: candidateDetected.path, workId: "w-detected", coverSkipped: null }],
    });
    renderModal({ candidates: [candidateDetected] });
    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    fireEvent.click(within(unregistered).getByRole("button", { name: "1件を追加" }));
    await waitFor(() =>
      expect(screen.getByRole("tabpanel", { name: /^新規作品/ })).toBeInTheDocument(),
    );
    expect(screen.getByText("「検出済みDLsiteタイトル」を追加しました。")).toBeInTheDocument();
    expect(screen.queryByText(/追加できず|止まりました/)).toBeNull();
  });

  it("追加の間に新しい候補が現れて取り直した候補が空でないときは、新規作品へ移らない", async () => {
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [{ path: candidateDetected.path, workId: "w-detected", coverSkipped: null }],
    });
    appearedDuringRegister = [candidateUndetected];
    renderModal({ candidates: [candidateDetected] });
    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    fireEvent.click(within(unregistered).getByRole("button", { name: "1件を追加" }));
    await waitFor(() =>
      expect(screen.getByText("「検出済みDLsiteタイトル」を追加しました。")).toBeInTheDocument(),
    );
    expect(screen.queryByRole("tabpanel", { name: /^新規作品/ })).toBeNull();
  });

  it("追加のあと未登録に候補が残るときは、新規作品へ移らず未登録にとどまる", async () => {
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [{ path: candidateDetected.path, workId: "w-detected", coverSkipped: null }],
    });
    renderModal({ candidates: [candidateDetected, candidateUndetected] });
    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    fireEvent.click(
      within(unregistered).getByRole("checkbox", {
        name: `「${candidateUndetected.inferredTitle}」を選択`,
      }),
    );
    fireEvent.click(within(unregistered).getByRole("button", { name: "1件を追加" }));
    await waitFor(() =>
      expect(screen.getByText("「検出済みDLsiteタイトル」を追加しました。")).toBeInTheDocument(),
    );
    expect(screen.getByRole("tabpanel", { name: /^未登録/ })).toBeInTheDocument();
    expect(screen.queryByRole("tabpanel", { name: /^新規作品/ })).toBeNull();
  });

  it("全件追加に成功してもカバーを適用できなかった作品があれば、新規作品へ移りつつ作品名つきの警告トーストを出す", async () => {
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [
        { path: candidateDetected.path, workId: "w-detected", coverSkipped: "not_cached" },
        { path: candidateUndetected.path, workId: "w-undetected", coverSkipped: null },
      ],
    });
    renderModal({ candidates: [candidateDetected, candidateUndetected] });
    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    fireEvent.click(within(unregistered).getByRole("button", { name: "2件を追加" }));
    await waitFor(() =>
      expect(
        screen.getByText(
          "「検出済みDLsiteタイトル」他1件を追加しました。「検出済みDLsiteタイトル」はカバーを適用できませんでした。",
        ),
      ).toBeInTheDocument(),
    );
    expect(screen.getByRole("tabpanel", { name: /^新規作品/ })).toBeInTheDocument();
  });

  it("一部失敗の通知には、カバーを適用できなかった作品名を添える", async () => {
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [
        { path: candidateDetected.path, workId: "w-detected", coverSkipped: "unreadable" },
      ],
      failures: [{ path: candidateUndetected.path, message: "失敗" }],
    });
    renderModal({ candidates: [candidateDetected, candidateUndetected] });
    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    fireEvent.click(within(unregistered).getByRole("button", { name: "2件を追加" }));
    await waitFor(() =>
      expect(
        screen.getByText(
          "「検出済みDLsiteタイトル」を追加しました。1件は追加できず、未登録タブに残っています。「検出済みDLsiteタイトル」はカバーを適用できませんでした。",
        ),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByRole("tabpanel", { name: /^新規作品/ })).toBeNull();
  });

  it("1件も追加できなかったときは、中断でも全件失敗でも通知を出さず移動もしない", async () => {
    const registerSpy = vi.spyOn(workApi, "registerScanCandidates").mockResolvedValue({
      registered: [],
      failures: [],
      interruptedBy: new Error("通信エラー"),
    });
    onTestFinished(() => registerSpy.mockRestore());
    renderModal({ candidates: [candidateDetected] });
    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    fireEvent.click(within(unregistered).getByRole("button", { name: "1件を追加" }));
    await waitFor(() => expect(within(unregistered).getByRole("alert")).toBeInTheDocument());
    expect(screen.queryByText(/追加しました|追加して止まりました/)).toBeNull();
    expect(screen.queryByRole("tabpanel", { name: /^新規作品/ })).toBeNull();
  });

  it("途中で止まったときは追加できた作品名つきの警告トーストを出して未登録タブにとどまる", async () => {
    const registerSpy = vi.spyOn(workApi, "registerScanCandidates").mockResolvedValue({
      registered: [{ path: candidateDetected.path, workId: "w-detected", coverSkipped: null }],
      failures: [],
      interruptedBy: new Error("通信エラー"),
    });
    onTestFinished(() => registerSpy.mockRestore());
    renderModal({ candidates: [candidateDetected, candidateUndetected] });
    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    fireEvent.click(within(unregistered).getByRole("button", { name: "2件を追加" }));
    await waitFor(() =>
      expect(
        screen.getByText("「検出済みDLsiteタイトル」を追加して止まりました。"),
      ).toBeInTheDocument(),
    );
    expect(screen.getByRole("tabpanel", { name: /^未登録/ })).toBeInTheDocument();
    expect(screen.queryByRole("tabpanel", { name: /^新規作品/ })).toBeNull();
  });

  it("候補登録に成功すると作品一覧・値一覧・DLsite通知・スマートフォルダーのクエリを無効化する", async () => {
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [{ path: candidateDetected.path, workId: "w-detected", coverSkipped: null }],
    });
    const { queryClient } = renderModal({
      candidates: [candidateDetected],
    });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    await expect.poll(() => unregistered.textContent).toContain(candidateDetected.inferredTitle);
    fireEvent.click(within(unregistered).getByRole("button", { name: "1件を追加" }));

    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["works"] }));
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: SMART_FOLDER_QUERY_KEYS.allGroups() });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["smartFolderWorks"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: SCAN_QUERY_KEYS.last() });
  });

  it("候補登録が部分失敗しても、成功分がある限り作品一覧等を無効化する", async () => {
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [{ path: candidateDetected.path, workId: "w-detected", coverSkipped: null }],
      failures: [{ path: candidateUndetected.path, message: "失敗" }],
    });
    const { queryClient } = renderModal({
      candidates: [candidateDetected, candidateUndetected],
    });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    await expect.poll(() => unregistered.textContent).toContain(candidateDetected.inferredTitle);
    fireEvent.click(within(unregistered).getByRole("button", { name: "2件を追加" }));

    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["works"] }));
    await waitFor(() =>
      expect(
        screen.getByText(
          "「検出済みDLsiteタイトル」を追加しました。1件は追加できず、未登録タブに残っています。",
        ),
      ).toBeInTheDocument(),
    );
    expect(screen.getByRole("tabpanel", { name: /^未登録/ })).toBeInTheDocument();
    expect(screen.queryByRole("tabpanel", { name: /^新規作品/ })).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("失敗");
  });

  it("追加に失敗した候補が取り直しで候補から外れても、失敗があれば新規作品へ移らない", async () => {
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [{ path: candidateDetected.path, workId: "w-detected", coverSkipped: null }],
      failures: [{ path: candidateUndetected.path, message: "フォルダーが見つかりません" }],
    });
    vanishedDuringRegister = [candidateUndetected.path];
    renderModal({ candidates: [candidateDetected, candidateUndetected] });
    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    fireEvent.click(within(unregistered).getByRole("button", { name: "2件を追加" }));
    await waitFor(() => expect(screen.getByText(/1件は追加できず/)).toBeInTheDocument());
    expect(screen.queryByRole("tabpanel", { name: /^新規作品/ })).toBeNull();
  });

  it("全件が項目ごとの失敗でも新規作品へ移らず、失敗理由を未登録タブに見せる", async () => {
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [],
      failures: [{ path: candidateDetected.path, message: "フォルダーが見つかりません" }],
    });
    renderModal({ candidates: [candidateDetected] });
    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    fireEvent.click(within(unregistered).getByRole("button", { name: "1件を追加" }));
    await waitFor(() =>
      expect(within(unregistered).getByRole("alert")).toHaveTextContent(
        "フォルダーが見つかりません",
      ),
    );
    expect(screen.queryByRole("tabpanel", { name: /^新規作品/ })).toBeNull();
  });

  it("候補の除外では作品一覧・値一覧・スマートフォルダーの再取得を行わない（AC#4）", async () => {
    const { queryClient } = renderModal({
      candidates: [candidateUndetected],
    });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    await expect.poll(() => unregistered.textContent).toContain(candidateUndetected.inferredTitle);
    await userEvent.click(
      within(unregistered).getByRole("button", {
        name: `「${candidateUndetected.inferredTitle}」の操作`,
      }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "除外" }));

    await waitFor(() =>
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: SCAN_QUERY_KEYS.candidateExclusions(),
      }),
    );
    expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: ["works"] });
    expect(invalidateSpy).not.toHaveBeenCalledWith({
      queryKey: SMART_FOLDER_QUERY_KEYS.allGroups(),
    });
    expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: ["smartFolderWorks"] });
  });

  it("未検出のRJコードをクリックで編集するとサーバーで直り、行の表示が更新され、登録はパスだけを送る", async () => {
    registerReply = buildScanCandidatesRegisterResponse({
      registered: [{ path: candidateUndetected.path, workId: "w-undetected", coverSkipped: null }],
    });
    renderModal({
      candidates: [candidateDetected, candidateUndetected],
    });

    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    fireEvent.click(within(unregistered).getByRole("button", { name: "—" }));
    const input = within(unregistered).getByPlaceholderText("RJコード");
    fireEvent.change(input, { target: { value: "RJ200002" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(api.requestsTo("POST /api/scan/candidates/rj-code")[0]?.body).toEqual({
        path: candidateUndetected.path,
        rjCode: "RJ200002",
      }),
    );
    await waitFor(() => expect(within(unregistered).getByText("RJ200002")).toBeInTheDocument());
    expect(within(unregistered).queryByPlaceholderText("RJコード")).toBeNull();

    fireEvent.click(
      within(unregistered).getByRole("checkbox", {
        name: `「${detectedDlsiteTitle}」を選択`,
      }),
    );
    expect(
      within(unregistered).getByRole("button", { name: "DLsiteから取得 1件" }),
    ).toBeInTheDocument();
    await userEvent.click(within(unregistered).getByRole("button", { name: "その他の操作" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "取得せずに追加" }));

    await waitFor(() =>
      expect(api.requestsTo("POST /api/scan/candidates/register")).toHaveLength(1),
    );
    expect(api.requestsTo("POST /api/scan/candidates/register")[0]?.body).toEqual({
      paths: [candidateUndetected.path],
      apply: { title: true, cover: true, tags: true, url: true },
    });
  });

  it("選んだ候補を除外でき、「元に戻す」で取り消せる", async () => {
    renderModal({
      candidates: [candidateDetected, candidateUndetected],
    });

    await showUnregisteredList();
    const unregistered = screen.getByRole("tabpanel", { name: /^未登録/ });
    await expect.poll(() => unregistered.textContent).toContain(candidateUndetected.inferredTitle);

    await userEvent.click(
      within(unregistered).getByRole("button", {
        name: `「${candidateUndetected.inferredTitle}」の操作`,
      }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "除外" }));

    await waitFor(() =>
      expect(api.requestsTo("POST /api/scan/candidates/exclude")[0]?.body).toEqual({
        paths: [candidateUndetected.path],
      }),
    );
    await waitFor(() =>
      expect(
        screen.getByText(`「${candidateUndetected.inferredTitle}」を除外しました`),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText(candidateUndetected.inferredTitle)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "元に戻す", hidden: true }));

    await waitFor(() =>
      expect(api.requestsTo("POST /api/scan/candidates/exclusions/restore")[0]?.body).toEqual({
        paths: [candidateUndetected.path],
      }),
    );
    await waitFor(() =>
      expect(screen.getByText(candidateUndetected.inferredTitle)).toBeInTheDocument(),
    );
  });

  it("新規作品のパスでFilesを、詳細アイコンで作品詳細を開く", async () => {
    const onOpenFiles = vi.fn();
    const onOpenWorkDetail = vi.fn();
    renderModal({ onOpenFiles, onOpenWorkDetail });
    await openTab("新規作品");
    await waitForListed(newWork.title);

    fireEvent.click(screen.getByRole("button", { name: /作品詳細を開く/ }));
    expect(onOpenWorkDetail).toHaveBeenCalledExactlyOnceWith(newWork.id);
    const pathButton = screen.getByRole("button", { name: "work-1" });
    fireEvent.click(pathButton);
    expect(onOpenFiles).toHaveBeenCalledOnce();
  });

  describe("更新済みタブ", () => {
    const updatedRecord = () => buildScanRecord({ updatedWorks: updatedFixture });

    it("記録が届いていて作品一覧だけ遅いあいだも、スケルトンの上にチップ行を出し続ける", async () => {
      mockApi({
        "GET /api/scan/candidates": () => ({ scanCompleted: true, candidates: [] }),
        "GET /api/scan/candidates/exclusions": { exclusions: [] },
        "GET /api/scan/last": () => updatedRecord(),
        "GET /api/scan/diagnostics": buildScanDiagnostics(),
        "GET /api/smart-folders/:id/works": () => new Promise<never>(() => {}),
      });
      renderModal({ record: updatedRecord(), newCount: 0 });
      await openTab("更新済み");

      expect(await screen.findByText("読み込み中...")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^すべて/ })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "作品" })).toBeInTheDocument();
    });

    it("作品ごとに変化を1行ずつ出し、値の差分は出さない", async () => {
      renderModal({ record: updatedRecord() });
      await openTab("更新済み");
      await waitForListed("更新u1");

      expect(screen.getByText("旧/u1 → u1")).toBeInTheDocument();
      expect(screen.getByText("音声ファイル +3")).toBeInTheDocument();
      expect(screen.getByText("作品情報ファイルを更新")).toBeInTheDocument();
      expect(screen.getByText("ファイル構成を更新")).toBeInTheDocument();
    });

    it("種類で絞り込むとscanChangeで取り直し、件数0の種類は無効になる", async () => {
      renderModal({ record: updatedRecord() });
      await openTab("更新済み");
      await waitForListed("更新u1");

      expect(screen.getByRole("button", { name: /^移動\s*1$/ })).toBeEnabled();
      fireEvent.click(screen.getByRole("button", { name: /^移動/ }));
      await waitFor(() => {
        flushUnregisteredListSize();
        expect(screen.queryByText("更新u2")).toBeNull();
        expect(screen.getByText("更新u1")).toBeInTheDocument();
      });
      expect(
        api
          .requestsTo("GET /api/smart-folders/:id/works")
          .some((request) => request.url.searchParams.get("scanChange") === "moved"),
      ).toBe(true);
    });

    it("種類の絞り込みを切り替えても、ツールバーは残し、前の条件の行は出さない", async () => {
      renderModal({ record: updatedRecord() });
      await openTab("更新済み");
      await waitForListed("更新u2");

      fireEvent.click(screen.getByRole("button", { name: /^移動/ }));

      expect(screen.getByRole("button", { name: /^移動/ })).toBeInTheDocument();
      expect(screen.queryByText("更新u2")).toBeNull();
      await waitForListed("更新u1");
      expect(screen.queryByText("更新u2")).toBeNull();
      expect(screen.getByRole("button", { name: /^移動/ })).toBeInTheDocument();
    });

    it("作品タイトルを押すと作品詳細を開く", async () => {
      const onOpenWorkDetail = vi.fn();
      renderModal({ record: updatedRecord(), onOpenWorkDetail });
      await openTab("更新済み");
      await waitForListed("更新u1");

      fireEvent.click(screen.getByRole("button", { name: "更新u1" }));
      expect(onOpenWorkDetail).toHaveBeenCalledExactlyOnceWith("u1");
    });
  });
});

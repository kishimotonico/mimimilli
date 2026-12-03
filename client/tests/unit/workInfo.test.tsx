import { cleanup, render as baseRender, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { emptyDlsiteState, type Work } from "@mimimilli/shared";
import { WorkInfoPanel } from "../../src/features/library/ui/preview/WorkInfoPanel";
import { useWorkPageEditor } from "../../src/features/library/ui/preview/useWorkPageEditor";
import {
  formatAddedDate,
  formatDlsiteSummary,
  formatLastPlayed,
} from "../../src/features/library/ui/preview/workInfoFormat";
import { workTitleScale } from "../../src/features/library/ui/preview/workTitleScale";
import { apiError, mockApi } from "../helpers/api";
import { buildSettings, buildWork } from "../helpers/builders";

function Panel({ work }: { work: Work }) {
  return <WorkInfoPanel work={work} editor={useWorkPageEditor(work)} />;
}

// 編集の基盤（正本の読み込み）を持つので、通信を受けるプロバイダーの中で描く。
// 正本は読めないままにして、作品の値をそのまま見せる
function render(work: Work) {
  mockApi({
    "GET /api/works/:id/source": () => apiError(500, "internal"),
    "GET /api/tags": [],
    "GET /api/tag-prefixes": [],
    "GET /api/settings": buildSettings(),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return baseRender(
    <QueryClientProvider client={client}>
      <Panel work={work} />
    </QueryClientProvider>,
  );
}

afterEach(() => cleanup());

describe("WorkInfoPanel", () => {
  it("関連URLはラベルだけのリンクで出す", () => {
    render(
      buildWork({
        urls: [{ label: "サークルのサイト", url: "https://example.com/circle" }],
      }),
    );
    const link = screen.getByRole("link", { name: "サークルのサイト" });
    expect(link).toHaveAttribute("href", "https://example.com/circle");
  });

  it("javascript: などの危険なスキームはリンクにせず、ラベルだけを .is-plain で出す", () => {
    const work = buildWork();
    render({ ...work, urls: [{ label: "危険", url: "javascript:alert(1)" }] });
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("危険").closest(".mle-prv__link")).toHaveClass("is-plain");
  });

  it("関連URL・DLsite・追加日・最後に再生を値だけで出す", () => {
    render(
      buildWork({
        addedAt: "2026-09-14T03:00:00.000Z",
        lastPlayedAt: null,
        dlsite: { ...emptyDlsiteState(), rjCode: "RJ600256", status: "applied" },
      }),
    );
    const info = screen.getByRole("complementary");
    expect(within(info).getByText("関連URL")).toBeInTheDocument();
    expect(within(info).getByText("なし")).toBeInTheDocument();
    expect(within(info).getByText("RJ600256")).toBeInTheDocument();
    expect(within(info).getByText("追加日")).toBeInTheDocument();
    expect(within(info).getByText("最後に再生")).toBeInTheDocument();
    expect(within(info).getByText("—")).toBeInTheDocument();
    expect(
      within(info)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["関連URLを追加", "DLsite連携を開く"]);
  });
});

describe("workInfoFormat", () => {
  it("最後に再生は今日・昨日を日付の代わりにする", () => {
    const now = new Date(2026, 11, 4, 12, 0);
    expect(formatLastPlayed(new Date(2026, 11, 4, 21, 4).toISOString(), now)).toBe("今日 21:04");
    expect(formatLastPlayed(new Date(2026, 11, 3, 23, 40).toISOString(), now)).toBe("昨日 23:40");
    expect(formatLastPlayed(new Date(2026, 8, 14, 9, 5).toISOString(), now)).toBe(
      "2026-09-14 09:05",
    );
    expect(formatLastPlayed(null, now)).toBe("—");
  });

  it("追加日は YYYY-MM-DD", () => {
    expect(formatAddedDate(new Date(2026, 8, 14, 9).toISOString())).toBe("2026-09-14");
  });

  it("DLsiteは状態を1行で出す", () => {
    const state = emptyDlsiteState();
    expect(formatDlsiteSummary(state)).toEqual({ text: "未連携", isValue: false });
    expect(formatDlsiteSummary({ ...state, status: "skipped" })).toEqual({
      text: "連携しない",
      isValue: false,
    });
    expect(formatDlsiteSummary({ ...state, rjCode: "RJ1", status: "applied" })).toEqual({
      text: "RJ1",
      isValue: true,
    });
    expect(formatDlsiteSummary({ ...state, rjCode: "RJ1", status: "not_found" })).toEqual({
      text: "RJ1 · 見つかりません",
      isValue: true,
    });
  });
});

describe("workTitleScale", () => {
  it("33字以上でlong、57字以上でxlong", () => {
    expect(workTitleScale("あ".repeat(32))).toBe("normal");
    expect(workTitleScale("あ".repeat(33))).toBe("long");
    expect(workTitleScale("あ".repeat(56))).toBe("long");
    expect(workTitleScale("あ".repeat(57))).toBe("xlong");
  });
});

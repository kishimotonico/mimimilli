import { describe, expect, it } from "vitest";
import { computeDlsiteWorkDiff, defaultDlsiteApplySelection } from "@mimimilli/shared";
import {
  buildDlsiteDiffView,
  countDlsiteSelection,
} from "../../src/features/work-page/model/dlsiteDiffView";
import { buildDlsitePreview } from "../helpers/builders";

const current = { title: "現在", tags: [], urls: [], hasCover: true } as const;

describe("buildDlsiteDiffView", () => {
  it("値の変わる項目は変更、同一と対象外は変更なしに分け、対象外には理由を付ける", () => {
    const preview = buildDlsitePreview({ title: "現在", url: "", coverUrl: null });
    const diff = computeDlsiteWorkDiff({ ...current, tags: [] }, preview.info, {
      coverCached: false,
    });

    const view = buildDlsiteDiffView(diff, true);

    expect(view.changes).toEqual([]);
    expect(view.fixed.map((row) => [row.field, row.state, row.reason])).toEqual([
      ["title", "same", null],
      ["url", "unavailable", "DLsiteにURLがありません"],
      ["cover", "unavailable", "DLsiteに画像がありません"],
    ]);
  });

  it("追加と置き換えは変更で、カバーは現在の設定有無と反映後の画像を表す", () => {
    const preview = buildDlsitePreview({ title: "取得" });
    const diff = computeDlsiteWorkDiff(current, preview.info, { coverCached: true });

    const view = buildDlsiteDiffView(diff, true);

    expect(view.changes.map((row) => [row.field, row.before, row.after])).toEqual([
      ["title", "現在", "取得"],
      ["url", "未設定", preview.info.url],
      ["cover", "設定済み", null],
    ]);
  });
});

describe("countDlsiteSelection", () => {
  it("初期選択は未設定の項目とタグの追加で、件数は選んだ変更の行とタグの合計", () => {
    const preview = buildDlsitePreview({ title: "取得", cvs: ["新CV"] });
    const diff = computeDlsiteWorkDiff({ ...current, hasCover: false }, preview.info, {
      coverCached: true,
    });
    const view = buildDlsiteDiffView(diff, false);
    const selection = defaultDlsiteApplySelection(diff);

    expect(selection).toMatchObject({ title: false, url: true, cover: true });
    expect(countDlsiteSelection(view, selection)).toBe(2 + selection.tags.length);
    expect(countDlsiteSelection(view, { ...selection, tags: [], url: false, cover: false })).toBe(
      0,
    );
  });
});

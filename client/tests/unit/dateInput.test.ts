import { describe, expect, it } from "vitest";
import { formatDateInput, parseDateInput } from "../../src/entities/library/dateInput";
import { parseIntegerInput } from "../../src/entities/library/numberInput";
import {
  candidateOf,
  EMPTY_DRAFTS,
  withValueDrafts,
} from "../../src/entities/library/ui/chipEditors/dateChoices";

describe("parseDateInput", () => {
  it("2026/12/01・2026-12-01・20261201 を同じ日付に読む。全角と前後の空白も受ける", () => {
    for (const text of [
      "2026/12/01",
      "2026-12-01",
      "20261201",
      "2026/12/1",
      " ２０２６／１２／０１ ",
    ]) {
      expect(parseDateInput(text.replace("／", "/"))).toBe("2026-12-01");
    }
  });

  it("日本語入力で区切りに出る長音（ー）・マイナス記号（−）・ハイフン（‐）も区切りに読む", () => {
    expect(parseDateInput("２０２６ー１２ー０１")).toBe("2026-12-01");
    expect(parseDateInput("2026−12−01")).toBe("2026-12-01");
    expect(parseDateInput("2026‐12‐01")).toBe("2026-12-01");
  });

  it("実在しない日付・範囲外の年・ほかの書き方は null", () => {
    for (const text of [
      "2026/02/30",
      "2026-13-01",
      "1969/12/31",
      "26/12/01",
      "12/01",
      "",
      "abc",
      "2026/12",
    ]) {
      expect(parseDateInput(text)).toBeNull();
    }
  });

  it("入力欄の書き方は YYYY/MM/DD", () => {
    expect(formatDateInput(parseDateInput("2026-12-01")!)).toBe("2026/12/01");
  });
});

describe("parseIntegerInput", () => {
  it("空は null、整数はその値（全角も可）、ほかは invalid", () => {
    expect(parseIntegerInput("  ")).toBeNull();
    expect(parseIntegerInput("７")).toBe(7);
    expect(parseIntegerInput("30")).toBe(30);
    for (const text of ["-1", "1.5", "a", "1e3", "1234567890"]) {
      expect(parseIntegerInput(text)).toBe("invalid");
    }
  });
});

describe("candidateOf", () => {
  it("日数は空・読めない・値の3つ。範囲の検証は shared に任せる（0日も値として返す）", () => {
    expect(candidateOf("within", EMPTY_DRAFTS)).toEqual({ state: "empty" });
    expect(candidateOf("within", { ...EMPTY_DRAFTS, within: "x" })).toEqual({ state: "invalid" });
    expect(candidateOf("before", { ...EMPTY_DRAFTS, before: "30" })).toEqual({
      state: "ok",
      value: { kind: "before", days: 30 },
    });
  });

  it("日付の範囲は片方だけでも値になる。両方空は効かず、読めない日付は invalid", () => {
    expect(candidateOf("range", EMPTY_DRAFTS)).toEqual({ state: "empty" });
    expect(candidateOf("range", { ...EMPTY_DRAFTS, from: "20261201" })).toEqual({
      state: "ok",
      value: { kind: "range", from: "2026-12-01", to: null },
    });
    expect(candidateOf("range", { ...EMPTY_DRAFTS, to: "2026/02/30" })).toEqual({
      state: "invalid",
    });
  });

  it("あり・なしの行は入力なしで値になり、年は選ぶまで空", () => {
    expect(candidateOf("exists", EMPTY_DRAFTS)).toEqual({ state: "ok", value: { kind: "exists" } });
    expect(candidateOf("year", EMPTY_DRAFTS)).toEqual({ state: "empty" });
    expect(candidateOf("year", { ...EMPTY_DRAFTS, year: "2024" })).toEqual({
      state: "ok",
      value: { kind: "year", year: "2024" },
    });
  });

  it("値を下書きへ写しても、ほかの行の下書きは変わらない", () => {
    const base = { ...EMPTY_DRAFTS, within: "7" };

    expect(withValueDrafts(base, { kind: "before", days: 30 })).toEqual({
      ...base,
      before: "30",
    });
    expect(
      withValueDrafts(base, { kind: "range", from: "2026-12-01" as never, to: null }),
    ).toMatchObject({ within: "7", from: "2026/12/01", to: "" });
  });
});

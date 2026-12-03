import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect } from "vitest";

/** ホバーで開くまで待ち、出ているツールチップの文言を検査して閉じる（無効なボタンも対象） */
export async function expectTooltip(trigger: HTMLElement, text: string) {
  await userEvent.hover(trigger);
  expect(await screen.findByRole("tooltip")).toHaveTextContent(text);
  await userEvent.unhover(trigger);
}

---
id: TASK-547.9
title: グリッドの作品タイルのフォーカスリングが行の描画範囲で上下を切られるのを直す
status: Done
assignee: []
created_date: '2026-12-04 16:31'
updated_date: '2026-12-04 16:34'
labels:
  - library
  - ui
dependencies: []
parent_task_id: TASK-547
ordinal: 694000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
2026-12-05 オーナーの動作確認で見つかった、master からある不具合。グリッドのタイル（button.mll-grid-tile）を押してから Shift などのキーを押すと :focus-visible になり、共通のフォーカスリング（base.css:79-83、2px solid var(--acc)、offset 2px）が出る。ところが行の .mll-grid-row / .mll-grid-row--square（work-grid.css:62,69）の content-visibility: auto が描画を行の矩形で切るので、上下が切れて左右だけ「（ ）」に見える。design-system.md の、一覧スクロール域内の行はリングを内側（--focus-ring-offset-clipped）に描く例外にグリッドタイルを加える。行の content-visibility は性能対策（TASK-59）なので外さない。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 グリッドのタイルにフォーカスしてキーを押すと、フォーカスリングがタイル全周に途切れず出る（行の端のタイルも）
- [x] #2 リングが複数選択のカーソルの枠・選択中の背景と重なっても読める
- [x] #3 design-system.md の例外の記述にグリッドタイルが入っている
- [x] #4 smoke でリングが切れないことを縛り、pnpm check && pnpm test が通る
<!-- AC:END -->

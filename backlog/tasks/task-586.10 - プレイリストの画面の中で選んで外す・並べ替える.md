---
id: TASK-586.10
title: プレイリストの画面の中で選んで外す・並べ替える
status: Done
assignee: []
created_date: '2026-12-11 13:51'
updated_date: '2026-12-11 15:07'
labels: []
dependencies:
  - TASK-586.5
parent_task_id: TASK-586
ordinal: 777000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-21 の段階5の後半。プレイリストの画面の中の複数選択・Delete・並べ替え・取り外しの元に戻す・「再生できない項目を外す」。TASK-586.5 の画面の上に作る。モックが正。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 画面の中で複数選択・Delete・並べ替えができ、取り外しはトーストで元に戻せる
- [x] #2 見出しの … から「再生できない項目を外す」（件数つき）ができ、元に戻せる
- [x] #3 モックとのスクショの比較が済んでいる
- [x] #4 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
行の … と右クリックに「プレイリストから外す」（複数は件数つき）、Delete、見出しの … に「再生できない項目を外す」（件数つき・0件は無効）。外すとトーストの「元に戻す」で items/restore。外したら次の行（無ければ手前）を選んでフォーカス。並べ替えは行全体をドラッグ（選択中なら選択全体）、一覧全体をドロップ先にして行の間の線で示し、items/move に before を送る。楽観更新、失敗時はトーストと取り直し。ドラッグのデータは playlist-items（playlistId・itemIds・refs・grabbedId）で TASK-586.7 が読める。キーボード並べ替えは既存の流儀が無いので作っていない。
<!-- SECTION:NOTES:END -->

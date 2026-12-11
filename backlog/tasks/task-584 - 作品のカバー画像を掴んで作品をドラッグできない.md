---
id: TASK-584
title: 作品のカバー画像を掴んで作品をドラッグできない
status: Done
assignee: []
created_date: '2026-12-11 05:47'
updated_date: '2026-12-11 05:53'
labels:
  - library
  - dnd
dependencies: []
priority: medium
ordinal: 764000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
作品の一覧（グリッド・リスト）で、カバー画像以外の部分を掴むと作品をドラッグ（サイドバーのコレクションへ落とす等、useWorkDragSource）できるが、カバー画像の上からは掴めないとユーザーが報告（2026-12-11）。ユーザーのブラウザ拡張の影響の可能性もある。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 カバー画像の上から掴めない原因を、拡張の無いブラウザで再現して特定する（img のネイティブドラッグ、pointer-events、別の要素の重なりなど）
- [x] #2 アプリ側の原因なら、グリッドとリストの両方でカバー画像の上から掴んでコレクションへ落とせる（smoke）
- [x] #3 pnpm check && pnpm test と pnpm test:smoke が通る
<!-- AC:END -->

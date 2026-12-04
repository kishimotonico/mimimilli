---
id: TASK-547.6
title: 作品をサイドバーのお気に入り・タグ1つのフォルダーへドラッグ＆ドロップで付ける
status: To Do
assignee: []
created_date: '2026-12-04 10:49'
updated_date: '2026-12-04 12:22'
labels:
  - library
  - ui
dependencies: []
parent_task_id: TASK-547
ordinal: 691000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR-0042 の基盤（Pragmatic drag and drop）と ADR-0045 の決定に従う。ドロップ先は条件がお気に入りだけ、またはタグ1つの付与だけのスマートフォルダー。落とすとお気に入りにする／そのタグを付ける（子3のAPI）。選択中の作品を掴んだら選択全体、選択外なら1件。複数のときは setCustomNativeDragPreview で「n件」の束を描く。作品一覧とサイドバーの自動スクロール。サイドバーの並べ替えのドラッグとはドラッグ元の種類で出し分ける。モバイルでは出さない（ADR-0006）。依存: 子2・子3。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 作品をお気に入り・タグ1つのフォルダーへ落とすと付与され、トーストの「元に戻す」で取り消せる
- [x] #2 それ以外のフォルダーの上ではドロップ先として光らず、落としても何も起きない
- [x] #3 選択中の作品を掴むと選択全体が運ばれ、ドラッグ中の見た目に件数が出る
- [x] #4 仮想化された作品一覧をスクロールしながらドラッグでき、サイドバーの並べ替えと干渉しない
- [ ] #5 ドロップの smoke があり、Windows の Chrome・Edge でドラッグイメージを実機で確かめている
<!-- AC:END -->

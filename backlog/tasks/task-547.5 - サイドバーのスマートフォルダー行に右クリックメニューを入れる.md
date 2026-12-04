---
id: TASK-547.5
title: サイドバーのスマートフォルダー行に右クリックメニューを入れる
status: Done
assignee: []
created_date: '2026-12-04 10:49'
updated_date: '2026-12-04 13:30'
labels:
  - library
  - ui
dependencies: []
parent_task_id: TASK-547
ordinal: 690000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
DRAFT-84。行の右クリックで複製・編集・削除を出し、＋メニューから「複製」を外す（＋は新しく足すもの、既存を元にする操作は行のメニューへ）。子4と同じメニューの部品を使う。依存: 子4の共通部分（先に入れる側が共通化する）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 スマートフォルダー行の右クリックで複製・編集・削除が出て、それぞれ今の操作と同じ結果になる
- [x] #2 ＋メニューに「複製」が無い
- [x] #3 サイドバーの並べ替え中は行の右クリックメニューを出さない、など並べ替えと干渉しない
- [x] #4 行のメニューの smoke がある
<!-- AC:END -->

---
id: TASK-547.2
title: 作品一覧の複数選択を入れる
status: Done
assignee: []
created_date: '2026-12-04 10:49'
updated_date: '2026-12-04 11:59'
labels:
  - library
  - ui
dependencies: []
parent_task_id: TASK-547
ordinal: 687000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-8「選び方」「選択中の見せ方」のとおり。grid とリストの両方。複数選択は URL に載せず、単一選択の ?work= は今のまま。Ctrl/Cmd+A は未読み込みの分も含むので、一覧と同じ条件で作品IDだけを返すAPIを使う（子3で足す。先に着手する場合は子3と型を合わせる）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Ctrl/Cmd+クリックで追加・解除、Shift+クリックと Shift+矢印で範囲選択、普通の矢印キーで単一選択の移動ができる
- [x] #2 Ctrl/Cmd+A で表示中の一覧の全件（未読み込みの分を含む）が選ばれる
- [x] #3 Esc・一覧の背景クリック・フォルダーや絞り込みの切り替えで選択が解除される
- [x] #4 2件以上選ぶと右ペインが閉じ、チップ帯右端が「12 / 248 件を選択」と解除の×になる
- [x] #5 grid でも範囲の先端の作品が見える位置までスクロールされる
- [x] #6 選択の状態遷移の unit テストと、範囲選択・全選択・解除の smoke がある
<!-- AC:END -->

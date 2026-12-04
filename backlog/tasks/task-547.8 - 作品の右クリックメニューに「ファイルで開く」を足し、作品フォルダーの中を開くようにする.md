---
id: TASK-547.8
title: 作品の右クリックメニューに「ファイルで開く」を足し、作品フォルダーの中を開くようにする
status: Done
assignee: []
created_date: '2026-12-04 16:11'
updated_date: '2026-12-04 16:24'
labels:
  - library
  - ui
dependencies: []
parent_task_id: TASK-547
ordinal: 693000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
2026-12-05 オーナーの動作確認のフィードバック。作品の右クリックメニュー（1件のとき）に「ファイルで開く」を足し、「作品ページを開く」の隣に置く。あわせて「ファイルで開く」の行き先を、作品フォルダーの親を開いて作品フォルダーを選んだ状態から、作品フォルダーそのものを開いた状態（カラムビューでは祖先の列で作品フォルダーが選ばれ、その右に中身）に変える。作品ページ・右ペインの警告・右クリックメニューのすべての入口で同じにする（ADR-0044「ファイルで開く」）。
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 作品を1件右クリックすると「ファイルで開く」が出て、複数選択のときは出ない
- [x] #2 どの入口の「ファイルで開く」でも、ファイルモードは作品フォルダーの中を開いた状態になる
- [x] #3 ADR-0045 の作品メニューの項目と design-system の記述が実装に合っている
- [x] #4 関係する unit と smoke があり、pnpm check && pnpm test が通る
<!-- AC:END -->

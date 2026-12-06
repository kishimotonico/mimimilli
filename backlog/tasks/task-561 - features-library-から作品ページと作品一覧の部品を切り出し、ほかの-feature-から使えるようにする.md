---
id: TASK-561
title: features/library から作品ページと作品一覧の部品を切り出し、ほかの feature から使えるようにする
status: To Do
assignee: []
created_date: '2026-12-06 01:37'
labels:
  - library
  - refactor
  - architecture
dependencies:
  - TASK-560
priority: medium
ordinal: 713000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-17 の B。features/library（約124ファイル・1.2万行）が実質アプリのシェルで、サイドバー、LibraryNavigationProvider・LibraryBulkActionsProvider、作品ページ（WorkPageView・ui/preview）、作品の行・タイル・右クリックメニュー・ドラッグのデータ（model/workDrag.ts）・選択の atom・一括操作をすべて持つ。AppShell も features/library/model/sidebarAtoms を読む。feature 間の import は禁止なので、予定しているプレイリスト・トラックリストの feature から作品の部品を使えず、library に足すしかなくなる。置き場所（entities/work か、widgets 層を新設してレイヤー規則に足すか）は、実装前に設計表を出して合意する。DRAFT-88（作品ページの編集フックと集中モードの整理）と同じ範囲に触れるので、着手時に取り込むかを決める。詳細と根拠は backlog doc-17（全体レビュー 2026-12-06）
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 作品ページが features/library の外の feature になる
- [ ] #2 作品の行・タイル・右クリックメニュー・ドラッグのデータ・作品選択・一括操作が、features 以外の層に置かれ、新しい feature から import できる
- [ ] #3 サイドバーは節を受け取る形になり、AppShell が features/library の内部 atom を読まない
- [ ] #4 scripts/layer-boundary-rules.mjs と .oxlintrc.json が新しい配置に合わせて更新され、pnpm check が通る
- [ ] #5 docs/ARCHITECTURE.md のレイヤー境界の節が新しい配置を説明している
- [ ] #6 pnpm test:smoke が通る
<!-- AC:END -->

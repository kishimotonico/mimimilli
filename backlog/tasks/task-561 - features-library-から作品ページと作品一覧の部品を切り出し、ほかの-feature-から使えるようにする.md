---
id: TASK-561
title: features/library から作品ページと作品一覧の部品を切り出し、ほかの feature から使えるようにする
status: Done
assignee: []
created_date: '2026-12-06 01:37'
updated_date: '2026-12-06 11:26'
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
- [x] #1 作品ページが features/library の外の feature になる
- [x] #2 作品の行・タイル・右クリックメニュー・ドラッグのデータ・作品選択・一括操作が、features 以外の層に置かれ、新しい feature から import できる
- [x] #3 サイドバーは節を受け取る形になり、AppShell が features/library の内部 atom を読まない
- [x] #4 scripts/layer-boundary-rules.mjs と .oxlintrc.json が新しい配置に合わせて更新され、pnpm check が通る
- [x] #5 docs/ARCHITECTURE.md のレイヤー境界の節が新しい配置を説明している
- [x] #6 pnpm test:smoke が通る
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-560 のレビューから: WorkContextMenu は features/library の LibraryBulkActionsProvider と useWorkSelection にまだ依存している。作品一覧の部品を外へ出すときに扱いを決める

実装メモ: 層は shared←entities←widgets←features←app（widgets は features の下）。widgets/work-list・work-detail、features/work-page、選択は entities/library（scope 工場は作らない）、ドロップ先は library に残す、サイドバーは SidebarShell＋SidebarScroll（shared/ui/sidebar）と節。置換スクリプトと対応表は scratchpad の task-561（moves-all.txt・move.mjs ほか）。ADR-0048。AC6（フル smoke）は統括。

後続への申し送り（統合ブランチの最終レビューから。ドラフトは CLI で編集できないのでここに置く）
- DRAFT-81: サイドバーは節がスクロール領域を持つ形（shared/ui/sidebar/SidebarShell.tsx、features/library/ui/LibrarySidebarPanel.tsx の SidebarScroll）。右クリックメニューが scroll 要素を包む都合。節を2つ並べるときはスクロール領域の持ち方を決め直す
- DRAFT-95: widgets/work-list の選択はライブラリの route に直結（useWorkListSelection・WorkContextMenu・useWorkDragSource → entities/library の ?work= と multiWorkSelection、normalizeAppRoute は mode≠library で複数選択を捨てる）。別 mode の一覧では複数選択できず、単一選択はライブラリの状態を書き換える。WorkBulkActionsProvider は appMode≠library でトーストを取り下げる。focusListEntry は [data-work-list] が画面に1つの前提。features/work-page はライブラリの文脈（LibraryNavigationProvider・一覧キャッシュの隣・パンくず）が前提。resolveLibraryView の参照行はずれた。TASK-561 は済み
- DRAFT-92: 一覧の集合を決める項目の列挙は entities/library/model/folderWorksRequest.ts の viewSelectionScopeKey・viewListScopeKey と appRoute の normalize にも増えた。デバウンスは範囲のキー付き（useLibraryDebouncedSearchQuery）
- DRAFT-32: WorkGrid の measure() は shared/ui/useVirtualGrid.ts へ移り、TASK-559 でレイアウトの参照が変わったときだけ走る

申し送り（最終レビューから）: 同じタブで groupBy を変えると dropLibraryGroup が group・groupSort も落とすが、他タブでの変更を取り直したときは normalizeLibraryFolder が選択だけを捨て、URL の group（例: 山田）は残して今の groupBy で解釈する。揃えるかは DRAFT-95 か別タスクで決める
<!-- SECTION:NOTES:END -->

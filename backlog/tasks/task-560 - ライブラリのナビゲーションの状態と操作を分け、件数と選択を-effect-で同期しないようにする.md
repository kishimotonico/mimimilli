---
id: TASK-560
title: ライブラリのナビゲーションの状態と操作を分け、件数と選択を effect で同期しないようにする
status: To Do
assignee: []
created_date: '2026-12-06 01:37'
labels:
  - library
  - refactor
dependencies: []
priority: medium
ordinal: 712000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-17 の L3・L4・L5 と ADR-0031 の食い違い。LibraryNavigationContext が route 全体・解決済み view・folders・isPending・actions を1つの値で約20か所に配り（useLibraryNavigation.ts:155-190）、作品の選択や検索の確定でサイドバー・トップバーまで描き直す。WorkGrid と WorkListPane は nav.view しか使わないのに nav を受け取り、props でもバケツリレーしている。LibraryWorksBoundary の ResolvedWorks は件数と0件状態を useEffect で親の state に押し上げ、未確定へ戻す経路が3本あり、親は useLibrarySelectionCleanup の effect で route を補正する。作品選択は保持用と導出用の2つの atom を effect で書き戻し、スコープ変更のリセットも effect（useWorkSelection.ts:67-92）。ADR-0031 は navigate の複数回の呼び出しを1エントリーにまとめると定めるが、routeStore と useRouteHistorySync は順に1つずつ反映している。詳細と根拠は backlog doc-17（全体レビュー 2026-12-06）
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 操作（navigate 系）と状態が別々に購読でき、作品を選んだだけではサイドバーとトップバーが描き直されない
- [ ] #2 一覧の部品（WorkGrid・WorkListPane とその子）は nav ではなく必要な値だけを受け取る
- [ ] #3 作品一覧の件数と0件状態は同じ query のキャッシュから導き、子から親へ effect で書き上げる経路が無くなる
- [ ] #4 作品選択のスコープ違いは導出の中で空として解決し、選択の書き戻しとリセットの effect が無くなる
- [ ] #5 ADR-0031 の navigate の契約と routeStore の実装が一致する（どちらかを直す）
<!-- AC:END -->
